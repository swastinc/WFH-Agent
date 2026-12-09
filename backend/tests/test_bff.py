import json
import os
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from backend.app import app, contexts, ORIGIN
from backend.graph import graph_client, hierarchy, read_status, ServiceError
from backend.classifier import enforce_result, Classifier
from backend.presence import presence_spans

class Contracts(unittest.TestCase):
    def setUp(self):
        contexts.clear(); app.config['TESTING']=True
        self.client=app.test_client()
    def sign_in(self):
        cca=Mock(); cca.acquire_token_silent.return_value={'access_token':'test-token'}
        ctx=dict(account={'local_account_id':'manager'},claims={'name':'Manager','preferred_username':'manager@example.test'},oid='manager',cca=cca,expires=time.time()+3600,token_lock=threading.RLock(),classifier=Classifier(),history={},busy=False)
        contexts['test-session']=ctx
        with self.client.session_transaction() as s:s['sid']='test-session'
        return ctx
    def test_requires_authentication(self):
        self.assertEqual(self.client.get('/api/my-team').status_code,401)
        self.assertEqual(self.client.get('/api/employees/person/photo').status_code,401)
        data=self.client.get('/api/session').json
        self.assertFalse(data['authenticated'])
        self.assertEqual(set(data),{'configured','missing','authenticated','manager','aiConfigured','autoRefreshSeconds'})
    def test_session_logout_and_csrf(self):
        self.sign_in()
        self.assertTrue(self.client.get('/api/session').json['authenticated'])
        self.assertEqual(self.client.post('/auth/logout',headers={'Origin':'https://evil.test'}).status_code,403)
        self.assertTrue(self.client.post('/auth/logout',headers={'Origin':ORIGIN}).json['ok'])
        self.assertFalse(self.client.get('/api/session').json['authenticated'])
    def test_callback_rejects_missing_state(self):
        self.assertEqual(self.client.get('/auth/callback?code=secret').status_code,401)
        self.assertNotIn('secret',self.client.get('/auth/callback?code=secret').text)
    def test_callback_rotates_session_and_validates_tenant(self):
        ctx=self.sign_in(); ctx.pop('account'); ctx['flow']={'state':'expected'}
        ctx['cca'].acquire_token_by_auth_code_flow.return_value={'access_token':'token','id_token_claims':{'tid':'tenant','oid':'manager','name':'Manager'}}
        ctx['cca'].get_accounts.return_value=[{'local_account_id':'manager'}]
        with patch.dict(os.environ,{'TENANT_ID':'tenant'}):
            response=self.client.get('/auth/callback?state=expected&code=test-code')
        self.assertEqual(response.status_code,302)
        self.assertEqual(response.location,ORIGIN+'/overview')
        self.assertNotIn('test-session',contexts)
        with self.client.session_transaction() as s:self.assertNotEqual(s['sid'],'test-session')
        self.assertTrue(self.client.get('/api/session').json['authenticated'])
        self.assertEqual(self.client.get('/auth/callback?state=expected&code=test-code').status_code,401)
    def test_team_contract_and_cache(self):
        self.sign_in()
        employee={'@odata.type':'#microsoft.graph.user','id':'employee','displayName':'Person','accountEnabled':True}
        def graph(path):
            if path.startswith('/me?'):return {'id':'manager','displayName':'Manager'}
            if '/manager/directReports?' in path:return {'value':[employee]}
            if '/directReports?' in path:return {'value':[]}
            return {'id':'employee','availability':'Available','activity':'Available','statusMessage':None}
        with patch('backend.app.graph_client',return_value=graph) as provider:
            response=self.client.get('/api/my-team')
            self.assertEqual(response.status_code,200,response.text)
            row=response.json['rows'][0]
            self.assertEqual(row['classification']['classification'],'NO_STATUS_MESSAGE')
            self.assertEqual(row['presenceSpans']['availableSeconds'],0)
            self.assertEqual(row['reportingManagerId'],'manager')
            self.assertEqual(len(row['presenceHistory']),1)
            self.client.get('/api/my-team'); self.assertEqual(provider.call_count,1)
        self.assertEqual(self.client.get('/api/my-team?manager=other').status_code,400)
        self.assertEqual(self.client.get('/api/my-team?scope=invalid').status_code,400)
        self.assertEqual(self.client.get('/api/employees/outsider/photo').status_code,404)
    def test_cross_origin_graph_pagination(self):
        with self.assertRaises(ServiceError):graph_client('token')('https://evil.test/v1.0/users')
    def test_missing_account_state_fails_closed(self):
        with self.assertRaises(ServiceError):hierarchy(lambda _: {'value':[{'id':'e','@odata.type':'#microsoft.graph.user'}]},'m')
    def test_html_and_missing_status(self):
        self.assertEqual(read_status({})['state'],'unavailable')
        self.assertEqual(read_status({'statusMessage':None})['state'],'missing')
        value=read_status({'statusMessage':{'message':{'contentType':'html','content':'<p>work from home</p><script>bad()</script>'}}})
        self.assertEqual(value['message'],'work from home')
    def test_classification_validation(self):
        raw=dict(classification='WFH_CONFIRMED',confidence=.99,is_wfh_today=True,detected_start_date=None,detected_end_date=None,reason='Explicit declaration.')
        ctx=dict(today='2026-12-09',published=None,message='WFH')
        self.assertIsNone(enforce_result(raw,ctx)['is_wfh_today'])
        self.assertEqual(enforce_result(dict(raw,confidence=.1),ctx)['classification'],'UNCLEAR')
        with self.assertRaises(ValueError):enforce_result(dict(raw,extra=True),ctx)
    def test_presence_matches_javascript_reference(self):
        fixtures=json.loads((Path(__file__).parent/'presence_reference.json').read_text())
        for fixture in fixtures:
            with self.subTest(timezone=fixture['timezone'],now=fixture['now']):
                self.assertEqual(presence_spans(fixture['records'],fixture['timezone'],fixture['now']/1000),fixture['expected'])

if __name__=='__main__':unittest.main()
