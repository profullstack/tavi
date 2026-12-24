// The shared Tavi program as an HTTP API. No packages to install: Node 22 or newer.
// Server features (features/, vendor/) are copied in by tavi sync when the program uses them.
//
//   GET  /health        {"ok":true}
//   GET  /openapi.json  the OpenAPI 3.1 description (also served at /)
//   POST /run           JSON {"input":"..."} or a text/plain body
//
// tavi sync rewrites app.wasm, app.json and openapi.json. This file is yours to edit.
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const here=name=>fileURLToPath(new URL(name,import.meta.url))
const config=JSON.parse(readFileSync(here('./app.json'),'utf8'))
const openapi=readFileSync(here('./openapi.json'))
// A program that fits the kernel is WebAssembly. A full-language one is program.mjs.
const full=config.full?await import('./program.mjs'):null
const program=full?null:new WebAssembly.Module(readFileSync(here('./app.wasm')))
const LIMIT=65536
// Set TAVI_API_CORS to an origin (or *) to let a page on another origin call this.
const cors=process.env.TAVI_API_CORS

// Server features the program asked for, such as throttle(...) or leaderboard(...).
// Each one is a file in features/ that answers a request, or lets it pass.
const features=[]
// What features offer each other. auth sets session, so any feature can ask who is calling.
// admin is true for a request that carries TAVI_ADMIN_TOKEN, for routes only the owner may use.
const shared={session:async()=>null,accounts:false,
  admin:request=>{
    const token=process.env.TAVI_ADMIN_TOKEN,given=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')??'')?.[1]
    return !!token&&token.length>=24&&given===token
  }}
for(const feature of config.features??[])features.push(await (await import('./features/'+feature.name+'.mjs')).default(feature,config,process.env,shared))
features.sort((a,b)=>(b.first?1:0)-(a.first?1:0))
// A feature sees the address of the socket. Behind a proxy you run yourself, TAVI_TRUST_PROXY=1
// keeps the forwarded headers so each visitor is counted as themselves.
function webRequest(req,body){
  const headers=new Headers()
  for(const [key,value] of Object.entries(req.headers)){
    if(process.env.TAVI_TRUST_PROXY!=='1'&&(key==='forwarded'||key.startsWith('x-forwarded-')||key==='cf-connecting-ip'||key==='x-real-ip'))continue
    headers.set(key,String(value))
  }
  if(!headers.has('x-real-ip')&&!headers.has('x-forwarded-for'))headers.set('x-real-ip',req.socket.remoteAddress??'')
  const origin=process.env.TAVI_PUBLIC_URL||'http://'+(req.headers.host||'localhost')
  // /run is read by the server itself, so features see its headers only. Any other body goes to them.
  if(body===undefined)return new Request(new URL(req.url,origin),{method:['GET','HEAD'].includes(req.method)?req.method:'GET',headers})
  return new Request(new URL(req.url,origin),{method:req.method,headers,body})
}
async function readBody(req){
  const chunks=[]
  let size=0
  // Keep reading past the limit, up to 1 MiB, so the 413 reaches the client instead of a reset.
  for await(const chunk of req){
    size+=chunk.length
    if(size>LIMIT+1048576){req.destroy();return null}
    if(size<=LIMIT+1024)chunks.push(chunk)
  }
  return size>LIMIT+1024?null:Buffer.concat(chunks)
}
async function sendWeb(req,res,reply){
  const headers=Object.fromEntries(reply.headers)
  const cookies=reply.headers.getSetCookie()
  if(cookies.length)headers['set-cookie']=cookies
  if(cors&&!headers['access-control-allow-origin'])headers['access-control-allow-origin']=cors
  res.writeHead(reply.status,headers)
  res.end(req.method==='HEAD'?undefined:Buffer.from(await reply.arrayBuffer()))
}

// A new instance per request: no state is shared between callers.
// The result of a full-language program is a promise.
export function run(input=''){
  if(full)return full.evaluate(input).then(({outputs,charts,html})=>
    ({title:config.title,outputs:outputs.map(({label,value})=>({label,value})),...(charts.length?{charts}:{}),...(html?{html}:{})}))
  if(config.html)return {title:config.title,html:config.html,outputs:[]}
  const app=new WebAssembly.Instance(program).exports
  const data=Buffer.from(input)
  if(data.length>64512)app.memory.grow(Math.ceil((data.length-64512)/65536))
  new Uint8Array(app.memory.buffer,1024).set(data)
  app.evaluate(data.length)
  const values=new Float64Array(app.memory.buffer,0,config.outputs.length)
  const outputs=config.outputs.map((o,i)=>({label:o.label,value:o.text?input:values[i]}))
  const result={title:config.title,outputs:outputs.filter((o,i)=>!config.outputs[i].chart)}
  if(config.charts)result.charts=config.charts.map(c=>({...c,values:c.values.map(v=>typeof v==='number'?v:values[v.slot])}))
  return result
}

function send(res,status,body,type='application/json'){
  const headers={'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff'}
  if(cors)Object.assign(headers,{'access-control-allow-origin':cors,'access-control-allow-headers':'content-type, authorization','access-control-allow-methods':'GET, POST, PATCH, DELETE, OPTIONS'})
  res.writeHead(status,headers)
  res.end(Buffer.isBuffer(body)||typeof body==='string'?body:JSON.stringify(body))
}
const fail=(res,status,message)=>send(res,status,{error:{message,status}})

export const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(req.method==='OPTIONS')return send(res,204,'')
  if(features.length){
    try{
      let body
      if(path!=='/run'&&!['GET','HEAD'].includes(req.method)){
        body=await readBody(req)
        if(body===null)return fail(res,413,'The body is larger than '+LIMIT+' bytes.')
      }
      const request=webRequest(req,body)
      for(const feature of features){
        const reply=await feature.handle?.(request)
        if(reply)return await sendWeb(req,res,reply)
      }
      if(path==='/run'&&req.method==='POST'){
        // Who is running the program, when a feature such as auth can tell.
        req.user=await shared.session(request)
        req.request=request
        for(const feature of features){
          const reply=await feature.guard?.(request,{user:req.user})
          if(reply)return await sendWeb(req,res,reply)
        }
      }
    }catch(e){
      console.error(e)
      return fail(res,500,'A server feature failed.')
    }
  }
  if(req.method==='GET'&&path==='/health')return send(res,200,{ok:true})
  if(req.method==='GET'&&(path==='/'||path==='/openapi.json'))return send(res,200,openapi)
  if(path!=='/run')return fail(res,404,'Not found. Try POST /run or GET /openapi.json.')
  if(req.method!=='POST')return fail(res,405,'Use POST /run.')
  const chunks=[]
  let size=0
  // A body over the limit is answered at once. The rest is read and dropped, up to 1 MiB, so the client gets the
  // answer instead of a reset, and then the connection is closed.
  let refused=false
  req.on('data',chunk=>{
    size+=chunk.length
    if(refused){if(size>LIMIT+1048576)req.destroy();return}
    if(size>LIMIT+1024){refused=true;res.setHeader('connection','close');fail(res,413,'The body is larger than '+LIMIT+' bytes.')}
    else chunks.push(chunk)
  })
  req.on('end',async()=>{
    if(res.writableEnded)return
    try{
      const body=Buffer.concat(chunks).toString('utf8')
      let input=body,fields=null
      if((req.headers['content-type']||'').includes('json')){
        const parsed=body?JSON.parse(body):{}
        if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Expected a JSON object.')
        input=parsed.input??''
        fields=parsed
      }
      if(typeof input!=='string')throw Error('Expected input to be a string.')
      if(Buffer.byteLength(input)>LIMIT)return fail(res,413,'The input is larger than '+LIMIT+' bytes.')
      const result=await run(input)
      for(const feature of features)await feature.ran?.({input,body:fields,result,user:req.user??null,accounts:shared.accounts,request:req.request??null})
      send(res,200,result)
    }catch(e){fail(res,e instanceof SyntaxError?400:Number.isInteger(e.status)?e.status:400,e instanceof SyntaxError?'The body is not valid JSON.':e.message)}
  })
})

// Started directly: listen. Imported (a test, another server): the caller decides.
if(process.argv[1]===fileURLToPath(import.meta.url)){
  // Local by default. A container sets HOST=0.0.0.0 (see Dockerfile).
  server.listen(Number(process.env.PORT??8080),process.env.HOST??'127.0.0.1',()=>{
    const {address,port}=server.address()
    console.log(config.title+' API on http://'+address+':'+port)
  })
}
