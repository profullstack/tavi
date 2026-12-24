// The host inside a native executable. __tavi comes from engine.c, std and os from QuickJS.
import * as std from 'qjs:std'
import * as os from 'qjs:os'
import {setHost} from './runtime.js'
const native=globalThis.__tavi
globalThis.setTimeout??=(fn,ms=0,...a)=>os.setTimeout(()=>fn(...a),ms)
globalThis.clearTimeout??=id=>{if(id!==undefined&&id!==null)os.clearTimeout(id)}
globalThis.setInterval??=(fn,ms=0,...a)=>{const t={};const tick=()=>{t.id=os.setTimeout(()=>{tick();fn(...a)},ms)};tick();return t}
globalThis.clearInterval??=t=>{if(t)os.clearTimeout(t.id)}
const say=(write,parts)=>write(parts.map(p=>typeof p==='string'?p:p instanceof Error?p+'\n'+(p.stack??''):p&&typeof p==='object'?JSON.stringify(p):String(p)).join(' ')+'\n')
const out=text=>native.write(1,text),err=text=>native.write(2,text)
globalThis.console={log:(...a)=>say(out,a),info:(...a)=>say(out,a),debug:(...a)=>say(out,a),error:(...a)=>say(err,a),warn:(...a)=>say(err,a)}
globalThis.TextDecoder??=class{decode(b=new Uint8Array()){return b instanceof ArrayBuffer?native.decode(b,0,b.byteLength):native.decode(b.buffer,b.byteOffset,b.byteLength)}}
globalThis.TextEncoder??=class{encode(s=''){return new Uint8Array(native.encode(String(s)))}}
if(!globalThis.AbortController){
  class Signal{
    aborted=false;reason=undefined;onabort=null;#on=new Map()
    addEventListener(type,fn,o){if(type==='abort')this.#on.set(fn,!!o?.once)}
    removeEventListener(type,fn){this.#on.delete(fn)}
    throwIfAborted(){if(this.aborted)throw this.reason}
    fire(reason){
      if(this.aborted)return
      this.aborted=true;this.reason=reason??new Error('This operation was aborted')
      const event={type:'abort',target:this}
      this.onabort?.(event)
      for(const [fn] of [...this.#on]){this.#on.delete(fn);fn(event)}
    }
  }
  globalThis.AbortController=class{signal=new Signal();abort(reason){this.signal.fire(reason)}}
}
const fail=(code,path)=>{if(code<0)throw Object.assign(Error(std.strerror(-code)+': '+path),{code:-code===std.Error.ENOENT?'ENOENT':-code===std.Error.EACCES?'EACCES':'EIO'})}
const open=(path,mode)=>{const e={},f=std.open(path,mode,e);if(!f)fail(-e.errno,path);return f}
export const use=args=>setHost({
  kind:'quickjs',args,
  read:()=>new Uint8Array(native.read(65536)),write:out,error:err,terminal:()=>os.isatty(0),
  readFile(path){
    const f=open(path,'rb'),parts=[]
    let size=0
    try{for(;;){const b=new ArrayBuffer(65536),n=f.read(b,0,65536);if(n<=0)break;parts.push(new Uint8Array(b,0,n));size+=n}}finally{f.close()}
    const all=new Uint8Array(size);let at=0
    for(const p of parts){all.set(p,at);at+=p.length}
    return all
  },
  writeFile(path,data){
    const f=open(path,'wb')
    let short
    try{short=f.write(data.buffer,data.byteOffset,data.byteLength)!==data.byteLength}finally{if(f.close()<0)short=true}
    if(short)throw Object.assign(Error('Could not write all of '+path),{code:'EIO'})
  },
  exists:path=>os.stat(path)[1]===0,
  remove:path=>fail(os.remove(path),path),
  list(path){const [names,error]=os.readdir(path);fail(-error,path);return names.filter(n=>n!=='.'&&n!=='..')},
  env:name=>std.getenv(name),
  exit:code=>std.exit(code)
})
