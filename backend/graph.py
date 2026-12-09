import time
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse, quote
import requests
from bs4 import BeautifulSoup

class ServiceError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code

def request_json(url, **kwargs):
    for attempt in range(4):
        # Keep the method stable across retries, including OpenAI POSTs.
        method = kwargs.get('method', 'GET')
        options = {k:v for k,v in kwargs.items() if k != 'method'}
        response = requests.request(method, url, timeout=30, allow_redirects=False, **options)
        if (response.status_code == 429 or response.status_code >= 500) and attempt < 3:
            header = response.headers.get('retry-after')
            try: seconds = float(header) if header else 2**attempt
            except ValueError:
                try: seconds = parsedate_to_datetime(header).timestamp()-time.time()
                except (ValueError, TypeError): seconds = 1
            if seconds > 30: raise ServiceError(429, 'THROTTLED', 'Service is throttled. Retry later.')
            time.sleep(max(1, seconds)); continue
        if not 200 <= response.status_code < 300:
            raise ServiceError(response.status_code if response.status_code>=400 else 502, 'UPSTREAM_ERROR', f'Service returned HTTP {response.status_code}.')
        return response.json()

PROFILE_FIELDS = 'id,displayName,userPrincipalName,jobTitle,department,officeLocation,accountEnabled'
def graph_client(token, base='https://graph.microsoft.com/v1.0'):
    if base != 'https://graph.microsoft.com/v1.0': raise ServiceError(503,'CONFIGURATION','Only the Microsoft Graph global v1.0 endpoint is supported.')
    def graph(path):
        url = path if path.startswith('https:') else base+path
        parsed = urlparse(url)
        if parsed.scheme != 'https' or parsed.netloc != 'graph.microsoft.com' or not parsed.path.startswith('/v1.0/'):
            raise ServiceError(502,'INVALID_GRAPH_LINK','Invalid Graph pagination link.')
        try: return request_json(url, headers={'Authorization':f'Bearer {token}'})
        except ServiceError as error:
            if error.status == 403: raise ServiceError(403,'GRAPH_PERMISSION','Microsoft Graph denied access. Check delegated User.Read.All and Presence.Read.All admin consent and tenant policy.') from None
            raise
    return graph

def hierarchy(graph, manager_id, recursive=True):
    visited, queue, employees = {manager_id}, [(manager_id,0)], []
    while queue:
        parent, level = queue.pop(0)
        nxt, pages = f'/users/{quote(parent,safe="")}/directReports?$select={PROFILE_FIELDS}', set()
        while nxt:
            if nxt in pages: raise ServiceError(502,'GRAPH_PAGINATION','Circular Graph pagination detected.')
            pages.add(nxt); page = graph(nxt)
            if not isinstance(page.get('value'),list): raise ServiceError(502,'GRAPH_SCHEMA','Invalid reporting hierarchy response.')
            for user in page['value']:
                if user.get('@odata.type') != '#microsoft.graph.user': continue
                uid = user.get('id')
                if not isinstance(uid,str): raise ServiceError(502,'GRAPH_SCHEMA','Missing report ID.')
                if uid in visited: continue
                visited.add(uid)
                if len(visited)>5000: raise ServiceError(422,'HIERARCHY_LIMIT','Reporting hierarchy exceeds the configured safe limit; no partial result was returned.')
                if user.get('accountEnabled') is None: raise ServiceError(403,'PROFILE_PERMISSION','Graph did not return accountEnabled. Confirm full profile read permissions.')
                if user['accountEnabled'] is False: continue
                employees.append(dict(user, reportingManagerId=parent, level=level+1))
                if recursive: queue.append((uid,level+1))
            nxt = page.get('@odata.nextLink')
    return employees

def read_status(presence):
    empty = dict(state='unavailable',message=None,published=None,expiry=None)
    if 'statusMessage' not in presence: return empty
    status = presence['statusMessage']
    if status is None or status.get('message',{}) is None: return dict(empty,state='missing')
    message = status.get('message',{})
    if not isinstance(message.get('content'),str) or message.get('contentType','').lower() not in ('text','html'): return empty
    soup = BeautifulSoup(message['content'],'html.parser')
    for tag in soup(['script','style','img']): tag.decompose()
    for tag in soup.find_all(['p','div','br']): tag.append('\n')
    text = soup.get_text().strip()
    return dict(state='available' if text else 'missing',message=text,published=status.get('publishedDateTime'),expiry=status.get('expiryDateTime'))
