import {readSync,writeSync,readFileSync,writeFileSync,existsSync,rmSync,readdirSync} from 'node:fs'
import {isatty} from 'node:tty'
import {AsyncLocalStorage} from 'node:async_hooks'
import {setHost} from './runtime.js'
const store=new AsyncLocalStorage()
const again=e=>e.code==='EAGAIN'&&(Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10),true)
function put(fd,text){
  const data=Buffer.from(text)
  for(let at=0;at<data.length;)try{at+=writeSync(fd,data,at)}catch(e){
    if(e.code==='EPIPE')process.exit(0)
    if(!again(e))throw e
  }
}
export const use=args=>setHost({
  kind:'node',args,
  read(){
    const buffer=Buffer.allocUnsafe(65536)
    for(;;)try{return buffer.subarray(0,readSync(0,buffer))}catch(e){if(e.code==='EOF')return null;if(!again(e))throw e}
  },
  write:text=>put(1,text),error:text=>put(2,text),terminal:()=>isatty(0),
  readFile:path=>new Uint8Array(readFileSync(path)),writeFile:(path,data)=>writeFileSync(path,data),exists:existsSync,remove:path=>rmSync(path),
  list:path=>readdirSync(path),env:name=>process.env[name],exit:code=>process.exit(code),
  scope:(ctx,fn)=>store.run(ctx,fn),store:()=>store.getStore()
})
