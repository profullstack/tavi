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
    api=os.environ.get('TAVI_COOKBOOK_URL','')
    if not api.startswith('https://') or not api.endswith('/api/cookbook'):
        sys.exit('Set TAVI_COOKBOOK_URL to the HTTPS download endpoint first. A static site cannot store private emails.')
    paths=['design.css','fonts/display.ttf','fonts/OFL.txt','cover.png','book.js','index.html','site.js','compiler.mjs','stl.mjs','modules.mjs','modules.json','lib/index.html','playground/index.html','tools.css','playground.js','lib.js','wasm.mjs','results.json','cli-results.json','device.mjs','tavi.zip','tavi-cli.tar.gz','install.sh','tavi.bundle','SHA256SUMS']
    paths+=[str(x.relative_to(root)) for x in (root/'modules').glob('*.tavi')]
    paths+=['app/'+s for s in ['index.html','app.json','app.wasm','app.webmanifest','icon192.png','icon512.png','sw.js','view.js']]
    files=[]
    for path in paths:
        b=(root/path).read_bytes()
        if path=='book.js': b=b.replace(b"'./api/cookbook'",json.dumps(api).encode())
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
