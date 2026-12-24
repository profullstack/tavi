import {deviceSource} from './js-entry.mjs'
// Local stdio only. Evaluate through the import-free WebAssembly target.
import {createInterface} from 'node:readline'
import {readFileSync} from 'node:fs'
import {loadProgram} from './packages.mjs'
import {compile} from './compiler.mjs'
import {wasm} from './wasm.mjs'
import {beyondKernel,checkText} from './full.mjs'
// The service image ships package.json too. A copy without it still answers.
let version='0.0.0'
try{version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version}catch{}
const tools=['check','run'].map(action=>({
  name:'tavi_'+action,description:action==='check'?'Check a Tavi program, kernel or full language':'Run a Tavi program on a UTF-8 string. Kernel programs run as WebAssembly; full-language programs run in a sandbox with no network or files, a 5 s limit and 64 KiB of output',
  inputSchema:{type:'object',properties:{language:{type:'string',enum:['tavi','js','ts'],description:'JS and TS require static tavi: imports. Only the portable device subset runs here.'},source:{type:'string',maxLength:16384},input:{type:'string',maxLength:65536}},required:['source'],additionalProperties:false}
}))
export function dispatch(method,params={}){
  if(method==='initialize') return {protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'tavi',version}}
  if(method==='ping')return {}
  if(method==='tools/list')return {tools}
  if(method!=='tools/call')return null
  try{
    const {source,input=''}=params.arguments??{}
    if(!tools.some(t=>t.name===params.name))throw Error('Unknown Tavi tool')
    if(typeof source!=='string'||source.length>16384||typeof input!=='string'||input.length>65536)throw Error('Expected source up to 16384 characters and input up to 65536')
    const language=params.arguments.language??'tavi'
    if(!['tavi','js','ts'].includes(language))throw Error('Expected tavi, js or ts')
    const program=language==='tavi'?source:deviceSource('main.'+language,source)
    if(program===null)throw Error('MCP accepts device programs with static tavi: imports. Use the CLI for general scripts.')
    let ir
    try{ir=compile(program)}
    catch(error){
      // A full-language program can loop and allocate, so it is checked here and run by the tavi command.
      if(!beyondKernel(error))throw error
      try{checkText(program)}catch(other){throw other.syntax||(other.pos??Infinity)<(error.pos??0)?error:other}
      if(params.name==='tavi_check')return {content:[{type:'text',text:'OK, full language. Names and imports were checked. Run tavi check FILE for types.'}]}
      // A full-language program can loop and allocate, so it runs in the sandbox and the answer is a promise.
      return import('./full/sandbox.mjs').then(({runSandboxed})=>runSandboxed(program,input)).then(
        r=>({...(r.ok?{}:{isError:true}),content:[{type:'text',text:r.text||(r.ok?'Done, nothing printed':'Exited with code '+r.exit)}]}),
        e=>({isError:true,content:[{type:'text',text:e.message}]}))
    }
    const module=new WebAssembly.Module(wasm(ir))
    let text='OK'
    if(params.name==='tavi_run'){
      const values=evaluate(module,ir,input)
      if(ir.ui.charts)text=JSON.stringify(ir.ui.charts.map(c=>({...c,values:c.values.map(v=>typeof v==='number'?v:values[v.slot])})))
      else text=ir.ui.page??ir.outputs.map(({label},i)=>(label?label+': ':'')+values[i]).join('\n')
    }
    return {content:[{type:'text',text}]}
  }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
}
function evaluate(module,ir,input){
  const app=new WebAssembly.Instance(module).exports
  const data=Buffer.from(input)
  if(data.length>64512)app.memory.grow(Math.ceil((data.length-64512)/65536))
  new Uint8Array(app.memory.buffer,1024).set(data)
  app.evaluate(data.length)
  const values=new Float64Array(app.memory.buffer,0,ir.outputs.length)
  return ir.outputs.map(({ref},i)=>ref.type==='string'?input:values[i])
}

async function program(file){
  const {ir,full}=await loadProgram(file)
  if(full)return fullProgram(full)
  const module=new WebAssembly.Module(wasm(ir))
  const exposed=new Map()
  ir.outputs.forEach((o,index)=>{
    if(o.tool)exposed.set(o.label,{index,description:o.description})
  })
  if(!exposed.size)throw Error('Add a tool declaration from the mcp module')
  const inputSchema=ir.input?{type:'object',properties:{input:{type:'string',maxLength:65536}},required:['input'],additionalProperties:false}
    :{type:'object',properties:{},additionalProperties:false}
  const catalog=Array.from(exposed,([name,{description}])=>({name,description,inputSchema}))
  return (method,params={})=>{
    if(method==='tools/list')return {tools:catalog}
    if(method!=='tools/call')return dispatch(method,params)
    try{
      const entry=exposed.get(params.name)
      if(!entry)throw Error('Unknown tool')
      const a=params.arguments??{}
      if(typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>k!=='input'||!ir.input))throw Error('Unexpected arguments')
      if(ir.input&&(typeof a.input!=='string'||a.input.length>65536))throw Error('Expected input text up to 65536 characters')
      const value=evaluate(module,ir,a.input??'')[entry.index]
      return {content:[{type:'text',text:String(value)}]}
    }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
  }
}

// The same server for a full-language program. It runs in this process: serve only programs you trust.
async function fullProgram(full){
  const {tools:declared,input}=full.meta
  if(!declared.length)throw Error('Add a tool declaration from the mcp module')
  const {prepare}=await import('./full.mjs'),{evaluate:run,show}=await prepare(full,[])
  const {pathToFileURL}=await import('node:url')
  const inputSchema=input?{type:'object',properties:{input:{type:'string',maxLength:65536}},required:['input'],additionalProperties:false}:{type:'object',properties:{},additionalProperties:false}
  const catalog=declared.map(t=>({...t,inputSchema}))
  return async(method,params={})=>{
    if(method==='tools/list')return {tools:catalog}
    if(method!=='tools/call')return dispatch(method,params)
    try{
      const a=params.arguments??{}
      if(!declared.some(t=>t.name===params.name))throw Error('Unknown tool')
      if(typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>k!=='input'||!input))throw Error('Unexpected arguments')
      if(input&&(typeof a.input!=='string'||a.input.length>65536))throw Error('Expected input text up to 65536 characters')
      const {default:main}=await import('tavi-entry:'+pathToFileURL(full.file).href)
      const found=(await run(main,a.input??'')).find(o=>o.tool&&o.label===params.name)
      if(!found)throw Error(params.name+' was not called for this input')
      return {content:[{type:'text',text:show(found.value)}]}
    }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
  }
}

export async function serve(file,args=[]){
  if(file==='--help'){console.log('tavi mcp [FILE.tavi [--list | --call NAME [--input TEXT]]]');return}
  const handle=file?await program(file):dispatch
  if(args.length){
    if(args[0]==='--list'&&args.length===1){
      console.log(JSON.stringify((await handle('tools/list')).tools,null,2))
      return
    }
    if(args[0]==='--call'&&(args.length===2||(args.length===4&&args[2]==='--input'))){
      const result=await handle('tools/call',{name:args[1],arguments:args.length===4?{input:args[3]}:{}})
      if(result.isError)throw Error(result.content[0].text)
      console.log(result.content[0].text)
      return
    }
    throw Error('See tavi mcp --help')
  }
  for await (const line of createInterface({input:process.stdin})){
    const send=(id,body)=>console.log(JSON.stringify({jsonrpc:'2.0',id,...body}))
    const error=(id,code,message)=>send(id,{error:{code,message}})
    let request
    try{request=JSON.parse(line)}catch{error(null,-32700,'Parse error');continue}
    if(request?.jsonrpc!=='2.0'||typeof request.method!=='string'){
      error(null,-32600,'Invalid request');continue
    }
    if(request.id===undefined)continue
    if(request.params!==undefined&&(!request.params||typeof request.params!=='object'||Array.isArray(request.params))){
      error(request.id,-32602,'Invalid params');continue
    }
    const result=await handle(request.method,request.params??{})
    if(result)send(request.id,{result})
    else error(request.id,-32601,'Unknown method')
  }
}
