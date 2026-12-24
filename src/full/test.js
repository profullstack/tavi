// test() and assertions. A test whose function takes a parameter is a property test: it runs on many random
// inputs, and a failure is reduced to a small one. Every random choice is a number on a tape, so shrinking
// edits the tape and runs the test again.
import {show} from './runtime.js'
import {isEqual} from './stl.js'
import {seededRandom} from './effects.js'
const tests=[]
export const registered=()=>tests
export function test(name,options,fn){
  if(typeof options==='function')[options,fn]=[{},options]
  if(typeof name!=='string'||typeof fn!=='function')throw TypeError('Use test("name", () => { ... })')
  tests.push({name,options,fn})
}
export class AssertionError extends Error{constructor(m){super(m);this.name='AssertionError'}}
export function assert(value,message='Expected a true value'){if(!value)throw new AssertionError(message)}
const text=v=>typeof v==='string'?JSON.stringify(v):show(v)
export function equal(actual,expected,message){
  if(!isEqual(actual,expected))throw new AssertionError((message?message+': ':'')+'expected '+text(expected)+', got '+text(actual))
}
export function near(actual,expected,within=1e-9){
  if(!(Math.abs(actual-expected)<=within))throw new AssertionError('expected '+text(expected)+' within '+within+', got '+text(actual))
}
export function throws(fn,match){
  const verify=e=>{
    if(match!==undefined&&!(match instanceof RegExp?match.test(e?.message??e):typeof match==='function'?e instanceof match:String(e?.message??e).includes(match)))
      throw new AssertionError('expected an error matching '+match+', got '+(e?.message??e))
    return e
  }
  const none=()=>{throw new AssertionError('expected an error')}
  let result
  try{result=fn()}catch(e){return verify(e)}
  if(typeof result?.then==='function')return result.then(none,verify)
  return none()
}
class Rejected extends Error{}
const MAX=4096
class Draw{
  #tape;#random;#depth=0
  used=[]
  values=[]
  constructor(tape,random){this.#tape=tape;this.#random=random}
  // One choice from 0 to n-1. Past the end of a replayed tape it is 0, the simplest choice.
  #choose(n){
    if(this.used.length>=MAX)throw new Rejected()
    const i=this.used.length
    const v=this.#random?Math.floor(this.#random.next()*n):Math.min(this.#tape[i]??0,n-1)
    this.used.push(v)
    return v
  }
  #value(make){
    this.#depth++
    let v
    try{v=make()}finally{this.#depth--}
    if(!this.#depth)this.values.push(v)
    return v
  }
  // Integers shrink toward 0, or toward the end of the range nearest 0.
  int(lo=-1000,hi=1000){
    if(!(Number.isSafeInteger(lo)&&Number.isSafeInteger(hi)&&lo<=hi))throw RangeError('Use whole numbers with the smaller first')
    return this.#value(()=>{
      const zero=Math.min(Math.max(0,lo),hi),up=hi-zero,down=zero-lo
      if(!down)return zero+this.#choose(up+1)
      if(!up)return zero-this.#choose(down+1)
      return this.#choose(2)?zero-this.#choose(down+1):zero+this.#choose(up+1)
    })
  }
  float(lo=-1000,hi=1000){
    return this.#value(()=>{
      const whole=this.int(Math.ceil(lo),Math.floor(hi)),part=this.#choose(1001)/1000
      return Math.min(hi,Math.max(lo,whole<0?whole-part:whole+part))
    })
  }
  bool(){return this.#value(()=>this.#choose(2)===1)}
  pick(xs){
    if(!xs.length)throw RangeError('pick needs at least one choice')
    return this.#value(()=>xs[this.#choose(xs.length)])
  }
  list(make,{min=0,max=20}={}){
    return this.#value(()=>{
      const out=[]
      while(out.length<max&&(out.length<min||this.#choose(8)>0))out.push(make(this))
      return out
    })
  }
  string({min=0,max=20,from='ab 0Z_é山😀\n"\'\\<'}={}){
    const set=[...from]
    return this.#value(()=>this.list(()=>set[this.#choose(set.length)],{min,max}).join(''))
  }
  // Skip inputs the property says nothing about.
  assume(condition){if(!condition)throw new Rejected()}
}
async function attempt(fn,tape,random){
  const draw=new Draw(tape,random)
  try{await fn(draw);return {ok:true,draw}}
  catch(error){return error instanceof Rejected?{ok:true,rejected:true,draw}:{ok:false,error,draw}}
}
const smaller=(a,b)=>a.length!==b.length?a.length<b.length:a.some((v,i)=>v<b[i]&&a.slice(0,i).every((x,j)=>x===b[j]))
async function shrink(fn,first){
  let best=first,budget=2000
  const attemptTape=async tape=>{
    if(budget--<=0||!smaller(tape,best.draw.used))return false
    const r=await attempt(fn,tape)
    if(r.ok||!smaller(r.draw.used,best.draw.used))return false
    best=r
    return true
  }
  for(let improved=true;improved&&budget>0;){
    improved=false
    for(let size=8;size>0;size--)for(let i=best.draw.used.length-size;i>=0;i--){
      const t=best.draw.used
      if(await attemptTape([...t.slice(0,i),...t.slice(i+size)]))improved=true
    }
    for(let i=0;i<best.draw.used.length;i++){
      let low=0
      // Zero first, then the smallest value that still fails, by halving.
      while(best.draw.used[i]>low){
        const t=[...best.draw.used],middle=low+Math.floor((t[i]-low)/2)
        t[i]=middle
        if(await attemptTape(t))improved=true
        else low=middle+1
      }
    }
  }
  return best
}
export async function runTests({filter='',seed,runs=100,report}){
  let passed=0,failed=0
  for(const {name,options,fn} of tests.splice(0)){
    if(!name.includes(filter))continue
    try{
      if(!fn.length){await fn();passed++;report({name,ok:true});continue}
      const start=options.seed??seed,random=seededRandom(start),count=options.runs??runs
      let used=0,failure
      for(let i=0;i<count*10&&used<count&&!failure;i++){
        const r=await attempt(fn,null,random)
        if(r.rejected)continue
        used++
        if(!r.ok)failure=r
      }
      if(!failure){
        if(!used)throw new AssertionError('assume() rejected every input')
        passed++;report({name,ok:true,cases:used});continue
      }
      const least=await shrink(fn,failure)
      failed++
      report({name,ok:false,error:least.error,values:least.draw.values.map(text),cases:used,seed:start})
    }catch(error){failed++;report({name,ok:false,error})}
  }
  return {passed,failed}
}
