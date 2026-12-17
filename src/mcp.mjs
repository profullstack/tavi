// Local stdio only. Evaluate through the import-free WebAssembly target.
import {createInterface} from 'node:readline'
import {compile} from './compiler.mjs'
import {wasm} from './wasm.mjs'
const tools=['check','run'].map(action=>({
  name:'tavi_'+action,description:action==='check'?'Check a Tavi program':'Run Tavi on a UTF-8 string using WebAssembly',
  inputSchema:{type:'object',properties:{source:{type:'string',maxLength:4096},input:{type:'string',maxLength:65536}},required:['source'],additionalProperties:false}
}))
export function dispatch(method,params={}){
  if(method==='initialize') return {protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'tavi',version:'0.2.2'}}
  if(method==='ping')return {}
  if(method==='tools/list')return {tools}
  if(method!=='tools/call')return null
  try{
    const {source,input=''}=params.arguments??{}
    if(!tools.some(t=>t.name===params.name))throw Error('Unknown Tavi tool')
    if(typeof source!=='string'||source.length>4096||typeof input!=='string'||input.length>65536)throw Error('Expected source up to 4096 characters and input up to 65536')
    const ir=compile(source)
    const module=new WebAssembly.Module(wasm(ir))
    let text='OK'
    if(params.name==='tavi_run'){
      const data=Buffer.from(input)
      const app=new WebAssembly.Instance(module).exports
      if(data.length>64512)app.memory.grow(Math.ceil(data.length/65536))
      new Uint8Array(app.memory.buffer,1024).set(data)
      app.evaluate(data.length)
      const values=new Float64Array(app.memory.buffer,0,ir.outputs.length)
      text=ir.outputs.map(({label,ref},i)=>(label?label+': ':'')+(ref.type==='string'?input:values[i])).join('\n')
    }
    return {content:[{type:'text',text}]}
  }catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
}
export async function serve(){
  for await (const line of createInterface({input:process.stdin})){
    let request
    try{request=JSON.parse(line)}catch{console.log(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}));continue}
    if(request?.id===undefined)continue
    const result=dispatch(request.method,request.params??{})
    console.log(JSON.stringify({jsonrpc:'2.0',id:request.id,...(result?{result}:{error:{code:-32601,message:'Unknown method'}})}))
  }
}
