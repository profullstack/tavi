"""Publish only the release directory, using c0mpute MCP and the free node."""
import os,sys,json,base64,time,mimetypes,urllib.request
from pathlib import Path
name='tavi'
def call(tool,**args):
    body={'jsonrpc':'2.0','id':1,'method':'tools/call','params':{'name':tool,'arguments':args}}
    request=urllib.request.Request('https://c0mpute.com/api/mcp',json.dumps(body).encode(),
        {'Content-Type':'application/json','Accept':'application/json, text/event-stream','Authorization':'Bearer '+os.environ['C0MPUTE_API_KEY']})
    with urllib.request.urlopen(request,timeout=90) as response:
        reply=json.load(response)
    if 'error' in reply:raise SystemExit(reply['error']['message'])
    r=reply['result']
    if r.get('isError'):raise SystemExit(r['content'][0]['text'])
    return json.loads(r['content'][0]['text'])
if __name__=='__main__':
    root=Path('out/site')
    paths=['index.html','site.js','compiler.mjs','wasm.mjs','results.json','tavi.zip','tavi.bundle','SHA256SUMS']
    paths+=['app/'+s for s in ['index.html','app.json','app.wasm','app.webmanifest','icon192.png','icon512.png','sw.js','view.js']]
    files=[]
    for path in paths:
        b=(root/path).read_bytes()
        files.append(dict(path=path,type=mimetypes.guess_type(path)[0] or 'application/octet-stream',base64=base64.b64encode(b).decode()))
    sites=call('hosting_pushes')['pushes']
    if any(s['name']==name for s in sites) and '--update' not in sys.argv:sys.exit('Existing site. Use --update to publish over it.')
    result=call('hosting_push',node='cloud',name=name,files=files)
    for _ in range(60):
        status=call('hosting_push_status',name=name)
        print(status,flush=True)
        item=status.get('push',status)
        if item['status']=='live':break
        if item['status']=='failed':sys.exit(1)
        time.sleep(5)
    else: sys.exit('Pending. Check hosting_push_status before retrying.')
