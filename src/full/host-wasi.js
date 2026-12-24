// The host of a hosted run: QuickJS compiled to WebAssembly (WASI), with no files, no network, no environment.
import * as std from 'qjs:std'
import {setHost} from './runtime.js'
import {install} from './qjs-shims.js'
const stream=fd=>fd===2?std.err:std.out
install({write:(fd,text)=>{stream(fd).puts(text);stream(fd).flush()}})
export const use=()=>setHost({
  kind:'sandbox',args:[],
  read(){const b=new ArrayBuffer(65536),n=std.in.read(b,0,65536);return new Uint8Array(b,0,n>0?n:0)},
  write:text=>std.out.puts(text),error:text=>std.err.puts(text),terminal:()=>false,
  env:()=>undefined,exit:code=>{std.out.flush();std.exit(code)}
})
// After the host and runtime have loaded: no code from strings, so a program cannot reach the engine's own modules.
export function lockdown(){
  const refuse=()=>{throw new EvalError('Code from strings is not available in a hosted run')}
  for(const f of [function(){},async function(){},function*(){},async function*(){}])
    Object.defineProperty(Object.getPrototypeOf(f),'constructor',{value:refuse,writable:false,configurable:false})
  const blocked=new Proxy(Function,{apply:refuse,construct:refuse})
  Object.defineProperty(globalThis,'Function',{value:blocked,writable:false,configurable:false})
  Object.defineProperty(globalThis,'eval',{value:refuse,writable:false,configurable:false})
}
