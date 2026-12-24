// Structured concurrency. No task outlives the call that started it: when one fails or wins,
// the others are cancelled through their AbortSignal and waited for before the result comes back.
import {clock} from './effects.js'
const start=(fn,signal)=>new Promise(resolve=>resolve(typeof fn==='function'?fn(signal):fn))
function group(){
  const control=new AbortController()
  return {signal:control.signal,cancel:reason=>{if(!control.signal.aborted)control.abort(reason)}}
}
class Cancelled extends Error{constructor(){super('Cancelled');this.name='Cancelled'}}
export async function all(tasks){
  const names=Array.isArray(tasks)?null:Object.keys(tasks)
  const {signal,cancel}=group()
  let failed=false,error
  const results=await Promise.all((names?Object.values(tasks):tasks).map(t=>start(t,signal).catch(e=>{
    if(!failed){failed=true;error=e;cancel(new Cancelled())}
  })))
  if(failed)throw error
  return names?Object.fromEntries(names.map((n,i)=>[n,results[i]])):results
}
async function first(tasks,onlySuccess){
  if(!tasks.length)throw RangeError('Give race at least one task')
  const {signal,cancel}=group(),errors=[]
  let done=false,winner
  await Promise.all(tasks.map(t=>start(t,signal).then(value=>({value}),error=>({error})).then(r=>{
    if(done)return
    if(onlySuccess&&'error' in r){errors.push(r.error);return}
    done=true;winner=r
    cancel(new Cancelled())
  })))
  if(!done)throw new AggregateError(errors,'Every task failed: '+errors.map(e=>e?.message??e).join('; '))
  if('error' in winner)throw winner.error
  return winner.value
}
// The first task to finish, whether it succeeds or fails.
export const race=tasks=>first(tasks,false)
// The first task to succeed.
export const raceOk=tasks=>first(tasks,true)
export async function scope(options,body){
  if(typeof options==='function')[options,body]=[{},options]
  const {max=Infinity}=options
  if(!(max>=1))throw RangeError('Use a max of 1 or more')
  const {signal,cancel}=group(),waiting=[],running=new Set()
  let active=0,failed=false,error
  const fail=e=>{if(!failed){failed=true;error=e;cancel(new Cancelled())}}
  const next=()=>{while(active<max&&waiting.length){active++;waiting.shift()()}}
  const fork=fn=>{
    const task=new Promise((resolve,reject)=>{
      waiting.push(()=>(signal.aborted?Promise.reject(signal.reason):start(fn,signal)).then(resolve,e=>{fail(e);reject(e)}).finally(()=>{active--;next()}))
    })
    running.add(task)
    task.catch(()=>{}).finally(()=>running.delete(task))
    next()
    return task
  }
  let value
  try{value=await body({fork,signal})}catch(e){fail(e)}
  while(running.size)await Promise.allSettled([...running])
  if(failed)throw error
  return value
}
export function sleep(ms,signal){
  if(!signal)return clock.sleep(ms)
  return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(signal.reason)
    const stop=()=>reject(signal.reason)
    signal.addEventListener('abort',stop,{once:true})
    clock.sleep(ms,signal).then(()=>{signal.removeEventListener('abort',stop);resolve()},reject)
  })
}
export class TimeoutError extends Error{constructor(ms){super('Timed out after '+ms+' ms');this.name='TimeoutError'}}
export const timeout=(ms,fn)=>race([fn,async signal=>{await sleep(ms,signal);throw new TimeoutError(ms)}])
