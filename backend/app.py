import os
import re
import secrets
import time
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo
import msal
import requests
from dotenv import load_dotenv
from flask import Flask, request, jsonify, redirect, session, send_from_directory, Response
from werkzeug.exceptions import HTTPException
from .graph import ServiceError, graph_client, hierarchy, read_status, PROFILE_FIELDS
from .classifier import Classifier
from .presence import presence_spans, stamp

ROOT=Path(__file__).resolve().parent.parent
load_dotenv(ROOT/'.env')
ORIGIN=os.getenv('APP_ORIGIN') or 'http://localhost:5173'
REDIRECT=os.getenv('REDIRECT_URI') or ORIGIN+'/auth/callback'
PRODUCTION=os.getenv('APP_ENV',os.getenv('NODE_ENV'))=='production'
if PRODUCTION and (not ORIGIN.startswith('https://') or REDIRECT!=ORIGIN+'/auth/callback'): raise RuntimeError('Production requires HTTPS APP_ORIGIN and matching REDIRECT_URI.')
SCOPES=['User.Read','User.Read.All','Presence.Read.All']
app=Flask(__name__,static_folder=None)
app.config.update(SECRET_KEY=os.getenv('SESSION_SECRET') or secrets.token_hex(48),SESSION_COOKIE_NAME='worksphere.sid',SESSION_COOKIE_HTTPONLY=True,SESSION_COOKIE_SAMESITE='Lax',SESSION_COOKIE_SECURE=ORIGIN.startswith('https:'),PERMANENT_SESSION_LIFETIME=28800,MAX_CONTENT_LENGTH=4096)
contexts={}
lock=threading.RLock()
sync_slots=threading.BoundedSemaphore(2)
def missing(): return [k for k in ('TENANT_ID','CLIENT_ID','CLIENT_SECRET','SESSION_SECRET') if not os.getenv(k) or (k=='SESSION_SECRET' and len(os.getenv(k,''))<32)]
def iso(): return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def context():
    ctx=contexts.get(session.get('sid'))
    if not ctx or not ctx.get('account') or ctx['expires']<=time.time(): raise ServiceError(401,'SIGN_IN_REQUIRED','Sign in with your Microsoft work account.')
    return ctx
@app.before_request
def prune():
    with lock:
        for key in list(contexts):
            if contexts[key]['expires']<=time.time(): contexts.pop(key,None)
def cleanup():
    while True:
        time.sleep(60)
        with lock:
            for key in list(contexts):
                ctx=contexts[key]
                if ctx['expires']<=time.time():
                    contexts.pop(key,None); continue
                if ctx.get('snapshot') and time.time()-ctx['snapshot']['created']>=60: ctx.pop('snapshot',None)
                classifier=ctx.get('classifier')
                if classifier:
                    with classifier.lock: classifier.cache={k:v for k,v in classifier.cache.items() if v[0]>time.time()}
threading.Thread(target=cleanup,daemon=True).start()

@app.after_request
def headers(response):
    response.headers.update({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
    return response
@app.errorhandler(Exception)
def error_response(error):
    if isinstance(error,HTTPException): return jsonify(code='REQUEST_ERROR',error=error.description),error.code
    if isinstance(error,requests.RequestException): error=ServiceError(502,'MICROSOFT_NETWORK','The backend could not reach the upstream service. Check server network access, proxy and certificate configuration, then retry.')
    if not isinstance(error,ServiceError): error=ServiceError(502,'CONNECTION_ERROR','Connection failed. Check backend configuration and try again. No results were substituted.')
    app.logger.error('request_failed code=%s status=%s',error.code,error.status)
    return jsonify(code=error.code,error=str(error)),error.status
def auth_result(result):
    if result and 'access_token' in result: return result
    codes=set(map(str,(result or {}).get('error_codes',[])))
    mapping=[({'7000215','7000222'},401,'MICROSOFT_CLIENT_SECRET','Microsoft rejected the application secret or it has expired. Set CLIENT_SECRET to the secret Value (not Secret ID), restart the backend, and sign in again.'),({'65001'},403,'MICROSOFT_CONSENT','Microsoft consent is required. Ask your administrator to grant the configured delegated permissions, then sign in again.'),({'50011'},400,'MICROSOFT_REDIRECT','Microsoft rejected the redirect URI. Match REDIRECT_URI to the Web redirect registered in Entra.'),({'9002326','9002327','700025'},400,'MICROSOFT_PLATFORM','Register the callback under the Web platform in Entra for this confidential backend application, then start a fresh sign-in.')]
    for matches,status,code,message in mapping:
        if codes & matches: raise ServiceError(status,code,message)
    numeric=next((c for c in codes if re.fullmatch(r'\d{4,10}',c)),None)
    if numeric: raise ServiceError(401,'MICROSOFT_AADSTS'+numeric,f'Microsoft rejected sign-in (AADSTS{numeric}). Share this error identifier to diagnose the application configuration; do not share the callback URL.')
    raise ServiceError(401,'MICROSOFT_SIGN_IN_RETRY','The Microsoft sign-in code or session is no longer valid. Open the app and start a fresh sign-in.')
def token(ctx):
    with ctx['token_lock']: return auth_result(ctx['cca'].acquire_token_silent(SCOPES,account=ctx['account']))['access_token']
@app.get('/api/session')
def session_info():
    ctx=contexts.get(session.get('sid'),{})
    claims=ctx.get('claims',{})
    return jsonify(configured=not missing(),missing=missing(),authenticated=bool(ctx.get('account')) and ctx.get('expires',0)>time.time(),manager={'name':claims.get('name'),'email':claims.get('preferred_username')} if ctx.get('account') else None,aiConfigured=bool(os.getenv('AI_API_KEY') and os.getenv('AI_MODEL')),autoRefreshSeconds=max(60,int(os.getenv('AUTO_REFRESH_SECONDS') or 300)))
@app.get('/auth/login')
def login():
    if missing(): raise ServiceError(503,'CONFIGURATION','Complete the backend .env configuration first.')
    if any(not re.fullmatch(r'[\da-f-]{36}',os.environ[k],re.I) for k in ('TENANT_ID','CLIENT_ID')): raise ServiceError(503,'CONFIGURATION','Tenant and client IDs must be GUIDs.')
    cca=msal.ConfidentialClientApplication(os.environ['CLIENT_ID'],authority='https://login.microsoftonline.com/'+os.environ['TENANT_ID'],client_credential=os.environ['CLIENT_SECRET'])
    flow=cca.initiate_auth_code_flow(SCOPES,redirect_uri=REDIRECT,prompt='select_account')
    with lock:
        contexts.pop(session.get('sid'),None)
        session.clear(); session['sid']=secrets.token_urlsafe(32); session.permanent=True
        contexts[session['sid']]=dict(cca=cca,flow=flow,expires=time.time()+600,token_lock=threading.RLock())
    return redirect(flow['auth_uri'])
@app.get('/auth/callback')
def callback():
    old=session.get('sid'); ctx=contexts.get(old)
    try:
        if not ctx or ctx['expires']<=time.time() or not request.args.get('code') or request.args.get('state')!=ctx.get('flow',{}).get('state'): raise ServiceError(401,'AUTH_FAILED','Microsoft sign-in was cancelled, denied, or expired. Try signing in again.')
        flow=ctx.pop('flow')
        try: result=auth_result(ctx['cca'].acquire_token_by_auth_code_flow(flow,request.args.to_dict()))
        except ValueError: raise ServiceError(401,'MICROSOFT_NONCE_MISMATCH','Microsoft sign-in security validation failed. Start a fresh sign-in from the app.') from None
        claims=result.get('id_token_claims',{})
        accounts=ctx['cca'].get_accounts()
        account=next((a for a in accounts if a.get('local_account_id')==claims.get('oid')),None)
        if claims.get('tid','').lower()!=os.environ['TENANT_ID'].lower() or not account or not claims.get('oid'): raise ServiceError(401,'AUTH_FAILED','Microsoft identity validation failed.')
        ctx.update(account=account,claims=claims,oid=claims['oid'],expires=time.time()+28800,classifier=Classifier(),history={},busy=False)
        with lock:
            contexts.pop(old,None); session.clear(); session['sid']=secrets.token_urlsafe(32); session.permanent=True; contexts[session['sid']]=ctx
        return redirect(ORIGIN+'/overview')
    except Exception:
        contexts.pop(old,None); raise
@app.post('/auth/logout')
def logout():
    if request.headers.get('Origin')!=ORIGIN: return jsonify(error='Invalid request origin.'),403
    with lock: contexts.pop(session.get('sid'),None)
    session.clear()
    return jsonify(ok=True)
@app.get('/api/employees/<uid>/photo')
def photo(uid):
    ctx=context(); access=ctx.get('photoAccess',{})
    if uid not in access.get('ids',set()) or time.time()-access.get('updated',0)>120: return Response(status=404)
    r=requests.get('https://graph.microsoft.com/v1.0/users/'+quote(uid,safe='')+'/photos/48x48/$value',headers={'Authorization':'Bearer '+token(ctx)},timeout=15,allow_redirects=False)
    kind=r.headers.get('content-type','').split(';')[0]
    if r.status_code!=200: return Response(status=404 if r.status_code==404 else 502)
    if kind not in ('image/jpeg','image/png','image/webp') or len(r.content)>1024*1024: return Response(status=502)
    return Response(r.content,content_type=kind)
@app.get('/api/my-team')
def my_team():
    ctx=context()
    if set(request.args)-{'scope','refresh'}: raise ServiceError(400,'INVALID_QUERY','Only reporting scope and refresh are accepted; manager IDs cannot be supplied.')
    scope=request.args.get('scope','all')
    if scope not in ('all','direct'): raise ServiceError(400,'INVALID_SCOPE','Invalid reporting scope.')
    tz=os.getenv('TEAM_TIMEZONE','Asia/Kolkata'); today=datetime.now(ZoneInfo(tz)).date().isoformat()
    with lock:
        snap=ctx.get('snapshot')
        if snap and snap['scope']==scope and snap['today']==today and time.time()-snap['created']<(15 if request.args.get('refresh')=='true' else 60): return jsonify(snap['data'])
        if ctx['busy'] or not sync_slots.acquire(blocking=False): raise ServiceError(429,'SYNC_BUSY','A synchronization is already running. Retry shortly.')
        ctx['busy']=True
    try:
        graph=graph_client(token(ctx),os.getenv('GRAPH_BASE_URL') or 'https://graph.microsoft.com/v1.0')
        manager=graph('/me?$select='+PROFILE_FIELDS)
        if manager.get('id')!=ctx['oid']: raise ServiceError(403,'IDENTITY_MISMATCH','Authenticated manager identity does not match Graph.')
        team=hierarchy(graph,manager['id'],scope=='all')
        def row(user):
            p=graph('/users/'+quote(user['id'],safe='')+'/presence')
            if p.get('id')!=user['id']: raise ServiceError(502,'GRAPH_SCHEMA','Presence identity mismatch.')
            s=read_status(p)
            return dict(presenceObservedAt=iso(),id=user['id'],name=user.get('displayName'),principalName=user.get('userPrincipalName'),designation=user.get('jobTitle'),department=user.get('department'),officeLocation=user.get('officeLocation'),reportingManagerId=user['reportingManagerId'],level=user['level'],presence=p.get('availability'),activity=p.get('activity'),statusMessage=s['message'],statusState=s['state'],published=s['published'],expiry=s['expiry'],classification=ctx['classifier'].classify(s,today))
        with ThreadPoolExecutor(max_workers=3) as pool: rows=list(pool.map(row,team))
        ids={r['id'] for r in rows}; ctx['photoAccess']=dict(ids=ids,updated=time.time()); ctx['history']={k:v for k,v in ctx['history'].items() if k in ids}
        for r in rows:
            history=[p for p in ctx['history'].get(r['id'],[]) if stamp(p['observedAt'])>time.time()-28800]
            history.append(dict(observedAt=r['presenceObservedAt'],presence=r['presence'],activity=r['activity']))
            r['presenceHistory']=history[-6000:]; ctx['history'][r['id']]=r['presenceHistory']; r['presenceSpans']=presence_spans(r['presenceHistory'],tz)
        data=dict(manager={'id':manager['id'],'name':manager.get('displayName')},scope=scope,rows=rows,lastSyncedAt=iso(),today=today)
        ctx['snapshot']=dict(scope=scope,today=today,created=time.time(),data=data)
        return jsonify(data)
    except Exception:
        ctx.pop('snapshot',None); raise
    finally:
        with lock: ctx['busy']=False; sync_slots.release()
@app.get('/')
@app.get('/<path:path>')
def frontend(path=''):
    if not PRODUCTION or path.split('/')[0] in ('api','auth'): return Response(status=404)
    dist=ROOT/'frontend'/'dist'
    target=(dist/path).resolve()
    if target.is_relative_to(dist.resolve()) and target.is_file(): return send_from_directory(dist,path)
    return send_from_directory(dist,'index.html')
