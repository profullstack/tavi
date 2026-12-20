// The shared Tavi program as an HTTP API. No dependencies: Node 22 or newer.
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
const program=new WebAssembly.Module(readFileSync(here('./app.wasm')))
const LIMIT=65536
// Set TAVI_API_CORS to an origin (or *) to let a page on another origin call this.
const cors=process.env.TAVI_API_CORS

// A new instance per request: no state is shared between callers.
export function run(input=''){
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
  if(cors)Object.assign(headers,{'access-control-allow-origin':cors,'access-control-allow-headers':'content-type','access-control-allow-methods':'GET, POST, OPTIONS'})
  res.writeHead(status,headers)
  res.end(Buffer.isBuffer(body)||typeof body==='string'?body:JSON.stringify(body))
}
const fail=(res,status,message)=>send(res,status,{error:{message,status}})

export const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(req.method==='OPTIONS')return send(res,204,'')
  if(req.method==='GET'&&path==='/health')return send(res,200,{ok:true})
  if(req.method==='GET'&&(path==='/'||path==='/openapi.json'))return send(res,200,openapi)
  if(path!=='/run')return fail(res,404,'Not found. Try POST /run or GET /openapi.json.')
  if(req.method!=='POST')return fail(res,405,'Use POST /run.')
  const chunks=[]
  let size=0
  req.on('data',chunk=>{
    size+=chunk.length
    if(size>LIMIT+1024){fail(res,413,'The body is larger than '+LIMIT+' bytes.');req.destroy()}
    else chunks.push(chunk)
  })
  req.on('end',()=>{
    if(res.writableEnded)return
    try{
      const body=Buffer.concat(chunks).toString('utf8')
      let input=body
      if((req.headers['content-type']||'').includes('json')){
        const parsed=body?JSON.parse(body):{}
        if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Expected a JSON object.')
        input=parsed.input??''
      }
      if(typeof input!=='string')throw Error('Expected input to be a string.')
      if(Buffer.byteLength(input)>LIMIT)return fail(res,413,'The input is larger than '+LIMIT+' bytes.')
      send(res,200,run(input))
    }catch(e){fail(res,400,e instanceof SyntaxError?'The body is not valid JSON.':e.message)}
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
