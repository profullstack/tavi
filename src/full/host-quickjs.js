// The host inside a native executable. __tavi comes from engine.c, std and os from QuickJS.
import * as std from 'qjs:std'
import * as os from 'qjs:os'
import {setHost} from './runtime.js'
import {install} from './qjs-shims.js'
const native=globalThis.__tavi
const out=text=>native.write(1,text),err=text=>native.write(2,text)
install({write:(fd,text)=>native.write(fd,text),encode:s=>new Uint8Array(native.encode(s)),decode:b=>native.decode(b.buffer,b.byteOffset,b.byteLength)})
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
