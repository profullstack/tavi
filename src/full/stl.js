// The "stl" package on ordinary arrays and objects, with no 128-slot limit. Nothing is modified in place.
import {installMethods} from './runtime.js'
const id=x=>x
const by=f=>f===undefined?id:typeof f==='function'?f:x=>x?.[f]
const list=x=>Array.isArray(x)?x:x==null?[]:Object.values(x)
const truthy=v=>v!==0&&!!v
export const isArray=x=>Array.isArray(x)
export const isObject=x=>x!==null&&typeof x==='object'
export const isNumber=x=>typeof x==='number'
export const identity=id
export const constant=x=>()=>x
export function isEqual(a,b){
  if(Object.is(a,b)||a===b)return true
  if(!isObject(a)||!isObject(b)||Array.isArray(a)!==Array.isArray(b)||Object.getPrototypeOf(a)!==Object.getPrototypeOf(b))return false
  if(a instanceof Date)return +a===+b
  if(a instanceof Map||a instanceof Set)return isEqual([...a],[...b])
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&isEqual(a[k],b[k]))
}
export const eq=isEqual
export const add=(a,b)=>a+b,subtract=(a,b)=>a-b,multiply=(a,b)=>a*b,divide=(a,b)=>a/b
export const gt=(a,b)=>a>b,gte=(a,b)=>a>=b,lt=(a,b)=>a<b,lte=(a,b)=>a<=b
export const abs=x=>Math.abs(x),sqrt=x=>Math.sqrt(x)
export const isFinite=x=>Number.isFinite(x),isInteger=x=>Number.isInteger(x)
const scaled=f=>(x,digits=0)=>{const s=10**digits;return f(x*s)/s}
export const floor=scaled(Math.floor),ceil=scaled(Math.ceil),round=scaled(v=>Math.floor(v+0.5))
export const clamp=(x,lo,hi)=>hi===undefined?Math.min(x,lo):Math.min(Math.max(x,lo),hi)
export const inRange=(x,lo,hi)=>{if(hi===undefined)[lo,hi]=[0,lo];return lo<hi?x>=lo&&x<hi:x>=hi&&x<lo}
export function range(start,end,step){
  if(end===undefined)[start,end]=[0,start]
  step??=start>end?-1:1
  return Array.from({length:Math.max(0,Math.ceil((end-start)/(step||1)))},(_,i)=>start+i*step)
}
export const rangeRight=(...a)=>range(...a).reverse()
export const times=(n,f=id)=>Array.from({length:Math.max(0,n)},(_,i)=>f(i))
export function get(x,path,fallback){
  let v=x
  for(const k of Array.isArray(path)?path:String(path).split('.'))v=v?.[k]
  return v===undefined?fallback:v
}
export const has=(x,path)=>get(x,path)!==undefined
export const assign=(...xs)=>Object.assign({},...xs)
export const defaults=(...xs)=>Object.assign({},...xs.reverse())
export const merge=(...xs)=>xs.reduce((a,b)=>{
  const out={...a}
  for(const [k,v] of Object.entries(b)){
    if(k==='__proto__')continue
    out[k]=isObject(out[k])&&isObject(v)&&!Array.isArray(v)?merge(out[k],v):v
  }
  return out
},{})
export const fromPairs=xs=>Object.fromEntries(xs)
export const zipObject=(ks,vs)=>Object.fromEntries(ks.map((k,i)=>[k,vs[i]]))
export const pick=(x,...ks)=>{const s=new Set(ks.flat().map(String));return Object.fromEntries(Object.entries(x).filter(([k])=>s.has(k)))}
export const omit=(x,...ks)=>{const s=new Set(ks.flat().map(String));return Object.fromEntries(Object.entries(x).filter(([k])=>!s.has(k)))}
export const mapValues=(x,f)=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,f(v,k)]))
export const pickBy=(x,f)=>Object.fromEntries(Object.entries(x).filter(([k,v])=>truthy(f(v,k))))
export const omitBy=(x,f)=>Object.fromEntries(Object.entries(x).filter(([k,v])=>!truthy(f(v,k))))
export const keys=x=>Object.keys(x),values=x=>Object.values(x),entries=x=>Object.entries(x),toPairs=entries
export const size=x=>typeof x==='string'?[...x].length:x instanceof Map||x instanceof Set?x.size:list(x).length
export const isEmpty=x=>!size(x)
export const reverse=x=>[...list(x)].reverse()
export const compact=x=>list(x).filter(truthy)
export const concat=(x,...r)=>[].concat(x,...r)
export const flatten=x=>list(x).flat(),flattenDeep=x=>list(x).flat(Infinity),flattenDepth=(x,d=1)=>list(x).flat(d)
export const chunk=(x,n=1)=>n<=0?[]:Array.from({length:Math.ceil(list(x).length/n)},(_,i)=>list(x).slice(i*n,(i+1)*n))
export const zip=(...xs)=>Array.from({length:Math.max(0,...xs.map(x=>x.length))},(_,i)=>xs.map(x=>x[i]))
export const unzip=x=>zip(...x)
export const zipWith=(...xs)=>{const f=xs.pop();return zip(...xs).map(r=>f(...r))}
export const slice=(x,a,b)=>list(x).slice(a,b)
export const fill=(x,v,a,b)=>[...x].fill(v,a,b)
export const nth=(x,i=0,fallback)=>{const v=list(x).at(i);return v===undefined?fallback:v}
export const head=x=>list(x)[0],first=head,last=x=>list(x).at(-1)
export const take=(x,n=1)=>list(x).slice(0,Math.max(0,n)),drop=(x,n=1)=>list(x).slice(Math.max(0,n))
export const takeRight=(x,n=1)=>n<=0?[]:list(x).slice(-n),dropRight=(x,n=1)=>n<=0?[...list(x)]:list(x).slice(0,-n)
export const tail=x=>drop(x),initial=x=>dropRight(x)
export function groupBy(x,f){
  const out={}
  f=by(f)
  for(const v of list(x)){const k=String(f(v));if(!Object.hasOwn(out,k))Object.defineProperty(out,k,{value:[],enumerable:true,writable:true,configurable:true});out[k].push(v)}
  return out
}
export const countBy=(x,f)=>mapValues(groupBy(x,f),v=>v.length),keyBy=(x,f)=>mapValues(groupBy(x,f),v=>v.at(-1))
export const map=(x,f)=>list(x).map((v,i)=>by(f)(v,i))
export const flatMap=(x,f)=>map(x,f).flat(),flatMapDeep=(x,f)=>map(x,f).flat(Infinity)
const ok=f=>{const g=by(f);return (v,i)=>truthy(g(v,i))}
export const filter=(x,f)=>list(x).filter(ok(f)),reject=(x,f)=>list(x).filter((v,i)=>!ok(f)(v,i))
export const partition=(x,f)=>[filter(x,f),reject(x,f)]
export const every=(x,f)=>list(x).every(ok(f)),some=(x,f)=>list(x).some(ok(f))
export const find=(x,f,d)=>{const v=list(x).find(ok(f));return v===undefined?d:v}
export const findLast=(x,f,d)=>{const v=list(x).findLast(ok(f));return v===undefined?d:v}
export const findIndex=(x,f)=>list(x).findIndex(ok(f)),findLastIndex=(x,f)=>list(x).findLastIndex(ok(f))
const until=(x,f)=>{const i=list(x).findIndex((v,j)=>!ok(f)(v,j));return i<0?list(x).length:i}
export const takeWhile=(x,f)=>list(x).slice(0,until(x,f)),dropWhile=(x,f)=>list(x).slice(until(x,f))
export const takeRightWhile=(x,f)=>reverse(takeWhile(reverse(x),f)),dropRightWhile=(x,f)=>reverse(dropWhile(reverse(x),f))
export const reduce=(x,f,...init)=>list(x).reduce((a,v,i)=>f(a,v,i),...init),reduceRight=(x,f,...init)=>list(x).reduceRight((a,v,i)=>f(a,v,i),...init)
export const sum=x=>list(x).reduce((a,b)=>a+b,0),product=x=>list(x).reduce((a,b)=>a*b,1)
export const sumBy=(x,f)=>sum(map(x,f)),mean=x=>{const v=list(x);return v.length?sum(v)/v.length:0},meanBy=(x,f)=>mean(map(x,f))
const best=(x,f,better)=>{let out=0,key,seen=false;f=by(f);for(const v of list(x)){const k=f(v);if(!seen||better(k,key)){out=v;key=k;seen=true}}return out}
export const min=x=>best(x,id,lt),max=x=>best(x,id,gt),minBy=(x,f)=>best(x,f,lt),maxBy=(x,f)=>best(x,f,gt)
export const includes=(x,v)=>indexOf(x,v)>=0
export const indexOf=(x,v)=>list(x).findIndex(y=>isEqual(y,v)),lastIndexOf=(x,v)=>list(x).findLastIndex(y=>isEqual(y,v))
export const sortedIndex=(x,v)=>{const i=x.findIndex(y=>!(y<v));return i<0?x.length:i},sortedLastIndex=(x,v)=>{const i=x.findIndex(y=>y>v);return i<0?x.length:i}
export const sortedIndexOf=indexOf,sortedLastIndexOf=lastIndexOf
export function orderBy(x,f,direction='asc'){
  if(!['asc','desc'].includes(direction))throw RangeError('Use "asc" or "desc"')
  const g=by(f),flip=direction==='desc'?-1:1
  return list(x).map((v,i)=>({v,i,k:g(v)})).sort((a,b)=>(a.k<b.k?-flip:a.k>b.k?flip:0)||a.i-b.i).map(o=>o.v)
}
export const sort=x=>orderBy(x),sortBy=(x,f)=>orderBy(x,f)
export function uniqBy(x,f){
  const g=by(f),seen=new Set(),deep=[]
  return list(x).filter(v=>{
    const k=g(v)
    if(!isObject(k)){if(seen.has(k))return false;seen.add(k);return true}
    if(deep.some(d=>isEqual(d,k)))return false
    deep.push(k)
    return true
  })
}
export const uniq=x=>uniqBy(x),sortedUniq=uniq,sortedUniqBy=uniqBy
const member=(xs,g)=>{const seen=new Set(xs.map(g)),deep=[...seen].filter(isObject);return v=>{const k=g(v);return seen.has(k)||isObject(k)&&deep.some(d=>isEqual(d,k))}}
export const differenceBy=(x,...r)=>{const g=by(r.pop()),hit=member(r.flat(),g);return list(x).filter(v=>!hit(v))}
export const difference=(x,...r)=>differenceBy(x,...r,id)
export const intersectionBy=(x,...r)=>{const g=by(r.pop()),hits=r.map(o=>member(o,g));return uniqBy(list(x).filter(v=>hits.every(h=>h(v))),g)}
export const intersection=(x,...r)=>intersectionBy(x,...r,id)
export const unionBy=(...xs)=>{const f=xs.pop();return uniqBy(xs.flat(),f)},union=(...xs)=>uniq(xs.flat())
export const xor=(...xs)=>uniq(xs.flatMap((x,i)=>difference(x,...xs.filter((_,j)=>j!==i))))
export const without=(x,...vs)=>difference(x,vs),pull=without,pullAll=(x,vs)=>difference(x,vs)
installMethods({sum,product,mean,sumBy,meanBy,min,max,minBy,maxBy,size,isEmpty,head,first,last,nth,tail,initial,take,takeRight,drop,dropRight,takeWhile,dropWhile,
  takeRightWhile,dropRightWhile,compact,flatten,flattenDeep,flattenDepth,chunk,reject,partition,groupBy,keyBy,countBy,sortBy,orderBy,uniq,uniqBy,union,unionBy,
  intersection,intersectionBy,difference,differenceBy,xor,without,get,zip,zipWith})
