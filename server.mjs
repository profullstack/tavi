import {createHash} from 'node:crypto'
import {compile} from './src/compiler.mjs'
import {modules} from './src/modules.mjs'
import {createRemote} from './src/remote.mjs'
import {createSnippets} from './src/snippets.mjs'
const remote=createRemote()
// The download form uses POST. The Git release also includes the public cookbook.
import http from 'node:http'
import {readFile,mkdir} from 'node:fs/promises'
import {resolve,extname} from 'node:path'
import {readdirSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
const root=resolve(process.env.PUBLIC_DIR||'out/site')
const data=resolve(process.env.DATA_DIR||'out/private')
const book=resolve(process.env.COOKBOOK||'cookbook/Tavi-Cookbook.pdf')
if([data,book].some(p=>p===root||p.startsWith(root+'/')))throw Error('Private files must live outside PUBLIC_DIR')
process.umask(0o077)
await mkdir(data,{recursive:true,mode:0o700})
const db=new DatabaseSync(data+'/requests.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS requests(email TEXT PRIMARY KEY, requested TEXT NOT NULL)')
const save=db.prepare("INSERT OR REPLACE INTO requests VALUES(?,datetime('now'))")
const prune=db.prepare("DELETE FROM requests WHERE requested < datetime('now','-90 days')")
const snippets=createSnippets(db,{origin:process.env.TAVI_ORIGIN||''})
prune.run()
setInterval(()=>{prune.run();snippets.prune()},24*3600*1000).unref()
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ttf':'font/ttf','.css':'text/css','.webp':'image/webp','.tavi':'text/plain;charset=utf-8','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.gz':'application/gzip','.sh':'text/plain;charset=utf-8','.zip':'application/zip','.bundle':'application/octet-stream','.pack':'application/octet-stream','.idx':'application/octet-stream'}
const allow=new Set(['AGENTS.md','agent-release.sh','handoff.sh','claude.sh','examples/stl.tavi','examples/charts.tavi','examples/chart-input.tavi','charts/charts.js','charts/chart-view.mjs','examples/machine.tavi','examples/ui.tavi','examples/form.tavi','docs/index.html','docs.css','docs.js','starters/SHA256SUMS',...['js','ts','extension','watch','app','form','charts','ios','android','desktop','pwa','cli','mcp','c0mpute'].map(k=>'starters/'+k+'.zip'),...modules.map(m=>'modules/'+m.name+'.tavi'),'index.html','site.js','book.js','design.css','fonts/display.ttf','fonts/OFL.txt','cover.png','results.json','cli-results.json','http-results.json','device.mjs','tavi.zip','tavi-cli.tar.gz','install.sh','tavi.bundle','SHA256SUMS','compiler.mjs','footer.mjs','promo.mjs','modules.mjs','showcase/index.html','showcase/main.tavi',...readdirSync(resolve(process.env.PUBLIC_DIR||'out/site','showcase')).filter(f=>f.endsWith('.webp')).map(f=>'showcase/'+f),'modules.json','lib/index.html','playground/index.html','tools.css','playground.js','lib.js','stl.mjs','wasm.mjs',...['view.js','sw.js','app.json','index.html','icon192.png','icon512.png','app.webmanifest','app.wasm'].flatMap(x=>['app/'+x,'starter/'+x,'forms/'+x,'charts/'+x])])
// The read-only Git mirror. Only the files a plain HTTP clone reads.
const mirror=/^tavi\.git\/(HEAD|packed-refs|info\/refs|objects\/info\/packs|objects\/pack\/pack-[0-9a-f]{40,64}\.(pack|idx))$/
const formScript=compile(modules.find(m=>m.name==='ui').form).ui.page.split('<script>')[1].split('</script>')[0]
const scriptHash=createHash('sha256').update(formScript).digest('base64')
const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-"+scriptHash+"'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://pit.world https://nichedb.dev; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
  const staticOrigin=process.env.TAVI_STATIC_ORIGIN
  const fromStatic=staticOrigin && req.headers.origin===staticOrigin
  const send=(status,body='',mime='text/plain')=>{res.writeHead(status,{'Content-Type':mime});res.end(body)}
  try{
    const path=req.url.split('?')[0]
    if(path==='/mcp'||path==='/.well-known/oauth-protected-resource/mcp')return remote?await remote(path,req,res,send):send(503,'MCP is not configured: set TAVI_ORIGIN with TAVI_MCP_PUBLIC=1 or an OAuth issuer')
    if(path==='/healthz')return send(200,'ok')
    if(path==='/api/snippets'||path.startsWith('/api/snippets/'))return await snippets.handle(path,req,res,send)
    if(path==='/api/cookbook'){
      res.setHeader('Cache-Control','no-store')
      if(fromStatic){
        res.setHeader('Access-Control-Allow-Origin',staticOrigin)
        res.setHeader('Access-Control-Allow-Methods','POST')
        res.setHeader('Access-Control-Allow-Headers','Content-Type')
        res.setHeader('Vary','Origin')
        if(req.method==='OPTIONS')return send(204)
      }
      if(req.method!=='POST')return send(405,'POST required')
      if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415)
      if(req.headers['sec-fetch-site']==='cross-site'&&!fromStatic)return send(403)
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req){body+=chunk;if(body.length>1024)return send(413)}
      let email,format
      try{
        const payload=JSON.parse(body)
        email=payload.email.trim().toLowerCase()
        format=payload.format??'pdf'
      }catch{return send(400)}
      const books={pdf:'application/pdf',epub:'application/epub+zip',html:'text/html;charset=utf-8',md:'text/markdown;charset=utf-8',zip:'application/zip'}
      if(typeof format!=='string'||!Object.hasOwn(books,format))return send(422)
      if(email.length>254||!/^[-a-z0-9._+%]{1,64}@[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)+$/i.test(email)||email.includes('..'))return send(422,'Use a valid email')
      const bytes=await readFile(format==='pdf'?book:resolve(book,'../Tavi-Cookbook.'+format)).catch(()=>null)
      if(!bytes)return send(503,'Book unavailable')
      save.run(email)
      res.setHeader('Content-Disposition','attachment; filename="Tavi-Cookbook.'+format+'"')
      return send(200,bytes,books[format])
    }
    if(!['GET','HEAD'].includes(req.method))return send(405)
    const route=path==='/' && req.headers.host?.split(':')[0]==='lib.tavi.pit.world'?'/lib':path
    const file=route.slice(1)+(['/docs','/lib','/playground','/showcase'].includes(route)?'/index.html':route.endsWith('/')?'index.html':'')
    if(route==='/tavi.git'||route==='/tavi.git/'){res.setHeader('Location','/#start');return send(302)}
    if(!allow.has(file)&&!mirror.test(file))return send(404)
    const content=await readFile(resolve(root,file)).catch(()=>null)
    return content?send(200,content,types[extname(file)]||'text/plain'):send(404)
  }catch{return send(500,'Request failed')}
})
server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1')
