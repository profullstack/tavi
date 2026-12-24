// The shared Tavi program as a local MCP server over stdio. No dependencies: Node 22 or newer.
//
// Tools: "run" evaluates the whole program on a string and returns every printed result.
// Each tool(...) declared with the mcp module is also offered by its own name.
//
// tavi sync rewrites app.wasm, app.json and mcp.json. This file is yours to edit.
import {createInterface} from 'node:readline'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const here=name=>fileURLToPath(new URL(name,import.meta.url))
const config=JSON.parse(readFileSync(here('./app.json'),'utf8'))
// A program that fits the kernel is WebAssembly. A full-language one is program.mjs.
const full=config.full?await import('./program.mjs'):null
const program=full?null:new WebAssembly.Module(readFileSync(here('./app.wasm')))
const LIMIT=65536

// A new instance per call: no state is shared between calls.
function evaluate(input){
  const app=new WebAssembly.Instance(program).exports
  const data=Buffer.from(input)
  if(data.length>64512)app.memory.grow(Math.ceil((data.length-64512)/65536))
  new Uint8Array(app.memory.buffer,1024).set(data)
  app.evaluate(data.length)
  const values=new Float64Array(app.memory.buffer,0,config.outputs.length)
  return config.outputs.map((o,i)=>o.text?input:values[i])
}
const inputSchema=config.input
  ? {type:'object',properties:{input:{type:'string',maxLength:LIMIT,description:config.prompt}},required:['input'],additionalProperties:false}
  : {type:'object',properties:{},additionalProperties:false}
const printed=config.outputs.filter(o=>!o.chart)
const declared=config.outputs.map((o,index)=>({...o,index})).filter(o=>o.tool&&o.label!=='run')
const tools=[
  {name:'run',inputSchema,description:[config.title+'.',config.subtitle,config.html?'Returns the HTML screen.':'Returns '+(!config.full&&printed.map(o=>o.label).join(', ')||'the results')+'.'].filter(Boolean).join(' ')},
  ...declared.map(o=>({name:o.label,description:o.description||o.label,inputSchema}))
]

async function handleFull(name,input){
  const {outputs,charts,html}=await full.evaluate(input)
  if(name!=='run'){
    const found=outputs.find(o=>o.tool&&o.label===name)
    if(!found)throw Error(name+' was not called for this input')
    return {content:[{type:'text',text:String(found.value)}]}
  }
  if(html)return {content:[{type:'text',text:html}]}
  const plain=outputs.map(({label,value})=>({label,value})),result={outputs:plain,...(charts.length?{charts}:{})}
  return {content:[{type:'text',text:[...plain.map(o=>o.label+': '+o.value),...charts.map(c=>JSON.stringify(c))].join('\n')}],structuredContent:result}
}
// The answer to one request, or a promise of it for a full-language program.
export function handle(method,params={}){
  if(method==='initialize')return {protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:config.name,version:config.version}}
  if(method==='ping')return {}
  if(method==='tools/list')return {tools}
  if(method!=='tools/call')return null
  try{
    const a=params.arguments??{}
    if(typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>k!=='input'||!config.input))throw Error('Unexpected arguments')
    if(config.input&&(typeof a.input!=='string'||Buffer.byteLength(a.input)>LIMIT))throw Error('Expected input text up to '+LIMIT+' bytes')
    const input=a.input??''
    if(full&&(params.name==='run'||declared.some(o=>o.label===params.name)))
      return handleFull(params.name,input).catch(e=>({isError:true,content:[{type:'text',text:e.message}]}))
    if(params.name==='run'){
      if(config.html)return {content:[{type:'text',text:config.html}]}
      const values=evaluate(input)
      const outputs=config.outputs.map((o,i)=>({label:o.label,value:values[i]})).filter((o,i)=>!config.outputs[i].chart)
      const result={outputs}
      if(config.charts)result.charts=config.charts.map(c=>({...c,values:c.values.map(v=>typeof v==='number'?v:values[v.slot])}))
      const text=config.charts?JSON.stringify(result.charts):outputs.map(o=>o.label+': '+o.value).join('\n')
      return {content:[{type:'text',text}],structuredContent:result}
    }
    const tool=declared.find(o=>o.label===params.name)
    if(!tool)throw Error('Unknown tool')
    return {content:[{type:'text',text:String(evaluate(input)[tool.index])}]}
  }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
}

// Started directly: serve stdio. Imported (a test, another server): the caller decides.
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const send=(id,body)=>console.log(JSON.stringify({jsonrpc:'2.0',id,...body}))
  const error=(id,code,message)=>send(id,{error:{code,message}})
  for await(const line of createInterface({input:process.stdin})){
    let request
    try{request=JSON.parse(line)}catch{error(null,-32700,'Parse error');continue}
    if(request?.jsonrpc!=='2.0'||typeof request.method!=='string'){error(null,-32600,'Invalid request');continue}
    // A notification has no id and gets no answer.
    if(request.id===undefined)continue
    if(request.params!==undefined&&(!request.params||typeof request.params!=='object'||Array.isArray(request.params))){error(request.id,-32602,'Invalid params');continue}
    const result=await handle(request.method,request.params??{})
    if(result)send(request.id,{result})
    else error(request.id,-32601,'Unknown method')
  }
}
