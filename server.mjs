import {modules} from './src/modules.mjs'
import {createRemote} from './src/remote.mjs'
const remote=createRemote()
// Private assets are outside the public root. Only POST can return the book.
import http from 'node:http'
import {readFile,mkdir} from 'node:fs/promises'
import {resolve,extname} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
const root=resolve(process.env.PUBLIC_DIR||'out/site')
const data=resolve(process.env.DATA_DIR||'out/private')
const book=resolve(process.env.COOKBOOK||'private/Tavi-Cookbook.pdf')
if([data,book].some(p=>p===root||p.startsWith(root+'/')))throw Error('Private files must live outside PUBLIC_DIR')
process.umask(0o077)
await mkdir(data,{recursive:true,mode:0o700})
const db=new DatabaseSync(data+'/requests.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS requests(email TEXT PRIMARY KEY, requested TEXT NOT NULL)')
const save=db.prepare("INSERT OR REPLACE INTO requests VALUES(?,datetime('now'))")
const prune=db.prepare("DELETE FROM requests WHERE requested < datetime('now','-90 days')")
prune.run()
setInterval(()=>prune.run(),24*3600*1000).unref()
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ttf':'font/ttf','.css':'text/css','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.zip':'application/zip','.bundle':'application/octet-stream'}
const allow=new Set([...modules.map(m=>'modules/'+m.name+'.tavi'),'index.html','site.js','book.js','design.css','fonts/display.ttf','fonts/OFL.txt','cover.png','results.json','tavi.zip','tavi.bundle','SHA256SUMS','compiler.mjs','modules.mjs','modules.json','lib/index.html','playground/index.html','tools.css','playground.js','lib.js','wasm.mjs',...['view.js','sw.js','app.json','index.html','icon192.png','icon512.png','app.webmanifest','app.wasm'].map(x=>'app/'+x)])
const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://pit.world; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
  const staticOrigin=process.env.TAVI_STATIC_ORIGIN
  const fromStatic=staticOrigin && req.headers.origin===staticOrigin
  const send=(status,body='',mime='text/plain')=>{res.writeHead(status,{'Content-Type':mime});res.end(body)}
  try{
    const path=req.url.split('?')[0]
    if(path==='/mcp'||path==='/.well-known/oauth-protected-resource/mcp')return remote?await remote(path,req,res,send):send(503,'OAuth issuer not configured')
    if(path==='/healthz')return send(200,'ok')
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
      let email
      try{email=JSON.parse(body).email.trim().toLowerCase()}catch{return send(400)}
      if(email.length>254||!/^[-a-z0-9._+%]{1,64}@[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)+$/i.test(email)||email.includes('..'))return send(422,'Use a valid email')
      const bytes=await readFile(book).catch(()=>null)
      if(!bytes)return send(503,'Book unavailable')
      save.run(email)
      res.setHeader('Content-Disposition','attachment; filename="Tavi-Cookbook.pdf"')
      return send(200,bytes,'application/pdf')
    }
    if(!['GET','HEAD'].includes(req.method))return send(405)
    const route=path==='/' && req.headers.host?.split(':')[0]==='lib.tavi.pit.world'?'/lib':path
    const file=route.slice(1)+(['/lib','/playground'].includes(route)?'/index.html':route.endsWith('/')?'index.html':'')
    if(!allow.has(file))return send(404)
    const content=await readFile(resolve(root,file)).catch(()=>null)
    return content?send(200,content,types[extname(file)]||'text/plain'):send(404)
  }catch{return send(500,'Request failed')}
})
server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1')
