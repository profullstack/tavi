// Files, time, randomness, environment and network as services a test can replace.
import {context,within,getHost} from './runtime.js'
const live={
  files:{
    read:path=>decode(bytesOf(path)),
    readBytes:path=>bytesOf(path),
    write:(path,data)=>need('writeFile')(path,typeof data==='string'?new TextEncoder().encode(data):data),
    exists:path=>need('exists')(path),
    remove:path=>need('remove')(path),
    list:(path='.')=>[...need('list')(path)].sort()
  },
  clock:{now:()=>Date.now(),
    // A cancelled sleep drops its timer, so it cannot keep a finished program alive.
    sleep:(ms,signal)=>new Promise(r=>{const id=setTimeout(r,ms);signal?.addEventListener('abort',()=>clearTimeout(id),{once:true})})},
  random:{next:()=>Math.random()},
  env:{get:name=>getHost().env?.(name)},
  net:{fetch:(...a)=>{
    const f=globalThis['fetch']
    if(!f)throw Error('This build has no network. Build it with --engine node')
    return f(...a)
  }}
}
const decode=b=>new TextDecoder().decode(b)
const bytesOf=path=>need('readFile')(path)
function need(name){
  const f=getHost()[name]
  if(!f)throw Error('There are no files here. Provide memoryFiles() or run the program as a command')
  return f
}
const service=name=>context().services[name]??live[name]
const proxy=(name,methods)=>Object.freeze(Object.fromEntries(methods.map(m=>[m,(...a)=>service(name)[m](...a)])))
export const files=proxy('files',['read','readBytes','write','exists','remove','list'])
export const clock=proxy('clock',['now','sleep'])
export const env=proxy('env',['get'])
export const net=proxy('net',['fetch'])
export const random=Object.freeze({
  next:()=>service('random').next(),
  int:(lo,hi)=>lo+Math.floor(service('random').next()*(hi-lo+1)),
  pick:xs=>xs[Math.floor(service('random').next()*xs.length)]
})
// Run fn, and everything it calls, with these services in place of the real ones.
export function provide(services,fn){
  for(const name of Object.keys(services))if(!Object.hasOwn(live,name))throw TypeError('Unknown service '+name+'. Use '+Object.keys(live).join(', '))
  const ctx=context()
  return within({...ctx,services:{...ctx.services,...services}},fn)
}
const missing=path=>Object.assign(Error('No such file: '+path),{code:'ENOENT'})
export function memoryFiles(initial={}){
  const data=new Map(Object.entries(initial).map(([k,v])=>[k,typeof v==='string'?new TextEncoder().encode(v):v]))
  const readBytes=path=>data.has(path)?data.get(path).slice():(()=>{throw missing(path)})()
  return {
    readBytes,read:path=>decode(readBytes(path)),
    write:(path,v)=>{data.set(path,typeof v==='string'?new TextEncoder().encode(v):v.slice())},
    exists:path=>data.has(path)||[...data.keys()].some(k=>k.startsWith(path.replace(/\/$/,'')+'/')),
    remove:path=>{if(!data.delete(path))throw missing(path)},
    list:(dir='.')=>{
      const prefix=dir==='.'||dir===''?'':dir.replace(/\/$/,'')+'/'
      return [...new Set([...data.keys()].filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length).split('/')[0]))].sort()
    }
  }
}
// Files that fail on the read or write you name, counted from 1.
export function faultyFiles({failRead=0,failWrite=0,on=memoryFiles()}={}){
  let reads=0,writes=0
  const fault=()=>{throw Object.assign(Error('Injected I/O error'),{code:'EIO'})}
  const count=fn=>(...a)=>++reads===failRead?fault():fn(...a)
  return {...on,read:count(on.read),readBytes:count(on.readBytes),write:(...a)=>++writes===failWrite?fault():on.write(...a)}
}
// Time that moves only when the program sleeps.
export function fixedClock(ms=0){
  let now=ms
  return {now:()=>now,sleep:async n=>{now+=n}}
}
export function seededRandom(seed=1){
  let s=seed>>>0
  return {next(){s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296}}
}
export const fixedEnv=(values={})=>({get:name=>Object.hasOwn(values,name)?values[name]:undefined})
