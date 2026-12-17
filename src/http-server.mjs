// Static file and fixed-upstream HTTP server. Only loaded by -m http-server.
import http from 'node:http'
import https from 'node:https'
import {isIP} from 'node:net'
import {open,realpath,stat,readFile} from 'node:fs/promises'
import {relative,join,isAbsolute,extname,sep} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {once} from 'node:events'

const help=`tavi -m http-server [PORT] [options]
  -d, --directory DIR        Serve this folder (default current directory)
  -b, --bind IP              Default 127.0.0.1 and ::1. Use :: for all interfaces.
  -p, --port PORT            Omit or pass 0 to select a free port.
  --proxy /api=http://host   Reverse proxy a path prefix. Repeat for more routes.
  --strip-prefix             Remove the matched prefix when forwarding
  --timeout SECONDS          Upstream inactivity timeout (default 30)
  --spa                      Serve index.html for missing HTML navigation routes
  --cert FILE --key FILE     Serve HTTPS using a PEM pair outside the web root
  --x402-preview             Local test offers only. Omit -d to open the bundled demo.
  --x402                     Live gateway using X402_SITE_URL, CRAWL_PAY_TO,
                             COINPAY_X402_KEY and optional X402_PRICE_CENTS
  --quiet                    Suppress request logs
  -h, --help                 Show this message`

function parse(args){
  const opts={root:'.',routes:[],timeout:30}
  for(let i=0;i<args.length;i++){
    const flag=args[i]
    const value=()=>{if(!args[i+1]||args[i+1].startsWith('-'))throw Error('Missing value for '+flag);return args[++i]}
    if(flag==='--directory'||flag==='-d')opts.root=value()
    else if(flag==='--bind'||flag==='-b'){
      opts.bind=value()
      if(!isIP(opts.bind)&&opts.bind!=='localhost')throw Error('Bind to an IPv4 or IPv6 address or localhost')
    }else if(flag==='--port'||flag==='-p'||/^\d+$/.test(flag)){
      const raw=flag.startsWith('-')?value():flag
      if(opts.port!==undefined||!/^\d+$/.test(raw)||Number(raw)>65535)throw Error('Specify one port from 0 to 65535')
      opts.port=Number(raw)
    }else if(flag==='--timeout'){
      opts.timeout=Number(value())
      if(!Number.isInteger(opts.timeout)||opts.timeout<1||opts.timeout>3600)throw Error('Timeout must be 1–3600 seconds')
    }else if(flag==='--spa')opts.spa=true
    else if(flag==='--x402'||flag==='--x402-preview'){
      if(opts.gateway)throw Error('Choose one x402 mode')
      opts.gateway=flag==='--x402-preview'?'preview':'live'
    }
    else if(flag==='--quiet')opts.quiet=true
    else if(flag==='--cert')opts.cert=value()
    else if(flag==='--key')opts.key=value()
    else if(flag==='--strip-prefix')opts.strip=true
    else if(flag==='--proxy'){
      const rule=value(),eq=rule.indexOf('='),prefix=rule.slice(0,eq)
      if(eq<1||!/^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)?$/.test(prefix))throw Error('Expected --proxy /api=http://127.0.0.1:3000')
      const target=new URL(rule.slice(eq+1))
      if(!['http:','https:'].includes(target.protocol)||target.username||target.password||target.search||target.hash)throw Error('Use an HTTP(S) upstream without credentials, query or fragment')
      if(opts.routes.some(r=>r.prefix===prefix))throw Error('Duplicate proxy prefix '+prefix)
      opts.routes.push({prefix,target})
    }else throw Error('Unknown argument '+flag+' (try --help)')
  }
  if(!!opts.cert!==!!opts.key)throw Error('Supply both --cert and --key')
  if(opts.strip&&!opts.routes.length)throw Error('--strip-prefix requires --proxy')
  opts.routes.sort((a,b)=>b.prefix.length-a.prefix.length)
  opts.port??=0
  return opts
}
const mime=new Map(Object.entries({
  html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',txt:'text/plain',
  json:'application/json',map:'application/json',webmanifest:'application/manifest+json',wasm:'application/wasm',
  svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',
  ico:'image/x-icon',avif:'image/avif',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf',
  mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',
  tavi:'text/plain',md:'text/markdown',xml:'application/xml',zip:'application/zip',gz:'application/gzip',csv:'text/csv'
}))
function fail(res,status,headers={}){
  if(res.headersSent){res.destroy();return}
  res.writeHead(status,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store',...headers})
  res.end(http.STATUS_CODES[status]+'\n')
}
function inside(root,file){
  const rel=relative(root,file)
  return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)&&!rel.split(sep).some(s=>s.startsWith('.')&&s!=='.well-known')
}
function range(header,size){
  const m=/^bytes=(\d*)-(\d*)$/.exec(header)
  if(!m)return null // Ignore unsupported or multipart range headers.
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]))
  const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1
  return start>end?false:{start,end}
}
async function staticFile(req,res,opts,path,raw,query){
  if(!['GET','HEAD'].includes(req.method))return fail(res,405,{allow:'GET, HEAD'})
  const locate=async file=>{
    const resolved=await realpath(file)
    if(!inside(opts.root,resolved))throw Object.assign(Error('Forbidden'),{code:'EACCES'})
    return resolved
  }
  let file
  try{
    file=await locate(join(opts.root,path))
    if((await stat(file)).isDirectory()){
      if(!raw.endsWith('/')){
        res.writeHead(308,{location:raw+'/'+query});res.end();return
      }
      file=await locate(join(file,'index.html'))
    }
  }catch(e){
    if(!opts.spa||e.code!=='ENOENT'||extname(path)||!req.headers.accept?.includes('text/html'))throw e
    file=await locate(join(opts.root,'index.html'))
  }
  if(!(await stat(file)).isFile())return fail(res,404)
  const fd=await open(file,'r')
  try{
    const {size,mtime,mtimeMs}=await fd.stat()
    const type=mime.get(extname(file).slice(1).toLowerCase())||'application/octet-stream'
    const etag='W/"'+size.toString(16)+'-'+mtimeMs.toString(16)+'"'
    const headers={'cache-control':'no-cache','last-modified':mtime.toUTCString(),etag,'accept-ranges':'bytes',
      'content-type':type+(type.startsWith('text/')?'; charset=utf-8':'')}
    const tags=req.headers['if-none-match']
    const date=Date.parse(req.headers['if-modified-since'])
    if(tags?tags.split(',').some(v=>v.trim()==='*'||v.trim().replace(/^W\//,'')===etag.slice(2)):Math.floor(mtimeMs/1000)*1000<=date){
      res.writeHead(304,headers);res.end();return
    }
    const part=req.headers.range&&!req.headers['if-range']?range(req.headers.range,size):null
    if(part===false)return fail(res,416,{'content-range':'bytes */'+size})
    if(part)headers['content-range']='bytes '+part.start+'-'+part.end+'/'+size
    headers['content-length']=part?part.end-part.start+1:size
    res.writeHead(part?206:200,headers)
    if(req.method==='HEAD'||!size){res.end();return}
    await pipeline(fd.createReadStream({...part,autoClose:false}),res)
  }finally{await fd.close()}
}
const hop=['connection','keep-alive','proxy-connection','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade']
function clean(headers){
  const h={...headers}
  for(const name of hop.concat((headers.connection||'').toLowerCase().split(',').map(v=>v.trim()))) delete h[name]
  return h
}
function forward(req,res,opts,route,raw,query){
  const {target,prefix}=route
  const transport=target.protocol==='https:'?https:http
  const headers=clean(req.headers)
  for(const key of Object.keys(headers))if(key==='forwarded'||key.startsWith('x-forwarded-')||key==='x-real-ip'||key==='expect')delete headers[key]
  headers.host=target.host
  headers['x-forwarded-for']=req.socket.remoteAddress
  headers['x-forwarded-proto']=req.socket.encrypted?'https':'http'
  const rest=opts.strip&&prefix!=='/'?raw.slice(prefix.length)||'/':raw
  const path=target.pathname.replace(/\/$/,'')+rest+query
  const upstream=transport.request({hostname:target.hostname.replace(/^\[|\]$/g,''),port:target.port||undefined,
    method:req.method,path,headers,agent:false},reply=>{
    clearTimeout(deadline)
    if(res.destroyed){reply.destroy();return}
    res.writeHead(reply.statusCode,clean(reply.headers))
    pipeline(reply,res).catch(()=>res.destroy())
  })
  const timeout=()=>{if(!res.writableEnded)fail(res,504);upstream.destroy()}
  const deadline=setTimeout(timeout,opts.timeout*1000)
  upstream.setTimeout(opts.timeout*1000,timeout)
  upstream.on('error',()=>{clearTimeout(deadline);if(!res.writableEnded&&!res.destroyed)fail(res,502)})
  res.on('close',()=>{clearTimeout(deadline);upstream.destroy()})
  req.on('error',()=>upstream.destroy())
  req.pipe(upstream)
}
async function serve(req,res,opts){
  res.setHeader('X-Content-Type-Options','nosniff')
  const i=req.url.indexOf('?'),raw=i<0?req.url:req.url.slice(0,i),query=i<0?'':req.url.slice(i)
  if(!opts.quiet)res.once('finish',()=>console.log(req.method,res.statusCode,JSON.stringify(raw)))
  if(opts.local&&!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host||''))return fail(res,403)
  if(!raw.startsWith('/')||raw.includes('//')||/%2f|%5c/i.test(raw))return fail(res,400)
  let path
  try{path=decodeURIComponent(raw)}catch{return fail(res,400)}
  if(/[\\\u0000-\u001f\u007f]/.test(path))return fail(res,400)
  if(path.split('/').some(p=>p.startsWith('.')&&p!=='.well-known'))return fail(res,403)
  if(opts.guard&&await opts.guard(req,res))return
  const route=opts.routes.find(r=>r.prefix==='/'||raw===r.prefix||raw.startsWith(r.prefix+'/'))
  if(route)return forward(req,res,opts,route,raw,query)
  return staticFile(req,res,opts,path,raw,query)
}
export async function start(args,retries=5){
  if(args.includes('--help')||args.includes('-h')){console.log(help);return}
  const opts=parse(args)
  const automatic=opts.port===0
  const preview=opts.gateway==='preview'
  const demo=new URL('./preview/',import.meta.url)
  if(preview&&!args.includes('-d')&&!args.includes('--directory'))opts.root=demo
  try{
    opts.root=await realpath(opts.root)
  }catch(e){
    if(e.code!=='ENOENT')throw e
    const standard=relative('out/web',opts.root)===''
    const help=standard?' Run tavi web FILE.tavi first, replacing FILE.tavi with your source path.':' Check --directory and your working directory.'
    const message='Directory '+opts.root+' does not exist.'+help
    if(!preview||!standard)throw Error(message)
    console.warn(message+' Showing the bundled x402 preview instead.')
    opts.root=await realpath(demo)
  }
  if(!(await stat(opts.root)).isDirectory())throw Error('Choose a directory to serve')
  const config={requestTimeout:120000,headersTimeout:15000,keepAliveTimeout:5000}
  if(opts.cert){
    for(const k of ['cert','key']){
      const file=await realpath(opts[k])
      const rel=relative(opts.root,file)
      if(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep))throw Error('Keep TLS files outside the served directory')
      config[k]=await readFile(file)
    }
  }
  opts.local=!opts.bind||['localhost','::1','127.0.0.1'].includes(opts.bind)
  if(opts.gateway){
    if(opts.gateway==='preview'&&!opts.local)throw Error('x402 preview is loopback only')
    opts.guard=(await import('./x402.mjs')).gateway(opts.gateway)
  }
  const hosts=!opts.bind||opts.bind==='localhost'?['127.0.0.1','::1']:[opts.bind]
  const servers=[]
  try{
    for(const host of hosts){
      const server=(opts.cert?https:http).createServer(config,(req,res)=>{
        serve(req,res,opts).catch(e=>{
          if(!res.destroyed)fail(res,({ENOENT:404,ENOTDIR:404,EACCES:403,EPERM:403,ELOOP:403})[e.code]||500)
        })
      })
      server.on('connect',(_req,s)=>s.end('HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n'))
      server.on('upgrade',(_req,s)=>s.end('HTTP/1.1 501 Not Implemented\r\nConnection: close\r\n\r\n'))
      try{
        server.listen({host,port:opts.port,ipv6Only:host==='::1'})
        await once(server,'listening')
      }catch(e){
        if(hosts.length>1&&['EADDRNOTAVAIL','EAFNOSUPPORT','EPROTONOSUPPORT'].includes(e.code))continue
        throw e
      }
      opts.port=server.address().port
      servers.push(server)
    }
    if(!servers.length)throw Error('No loopback interface available')
  }catch(e){
    await Promise.all(servers.map(server=>new Promise(done=>server.close(done))))
    if(e.code==='EADDRINUSE'){
      if(automatic&&retries>0)return start(args,retries-1)
      throw Error('Port '+opts.port+' is in use. Omit the port or pass 0 to select a free one.',{cause:e})
    }
    throw e
  }
  const urls=servers.map(server=>{
    const host=server.address().address
    return (opts.cert?'https':'http')+'://'+(isIP(host)===6?'['+host+']':host)+':'+opts.port+'/'
  })
  console.log('Serving '+opts.root+' at '+urls.join(' and '))
  if(preview)console.log('Preview only. Try '+urls[0]+'crawl?days=7 for a test HTTP 402 response.')
  if(!opts.local)console.warn('Network access enabled. Only serve files and upstreams you intend to share.')
  return servers
}
export async function main(args){
  const servers=await start(args)
  if(!servers)return
  const close=()=>{
    for(const server of servers)server.close()
    setTimeout(()=>servers.forEach(s=>s.closeAllConnections()),3000).unref()
  }
  process.once('SIGINT',close)
  process.once('SIGTERM',close)
}
