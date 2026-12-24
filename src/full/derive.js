// Read typed JSON and command-line flags. json<T>() gets its description of T from the compiler.
import {args as hostArgs,exit,getHost} from './runtime.js'
export class ShapeError extends TypeError{constructor(path,message){super(path?path+': '+message:message);this.name='ShapeError';this.path=path}}
const kind=v=>v===null?'null':Array.isArray(v)?'array':typeof v
const show=v=>typeof v==='string'?JSON.stringify(v.length>40?v.slice(0,40)+'…':v):typeof v==='number'?String(v):kind(v)==='object'||kind(v)==='array'?'an '+kind(v):String(v)
function describe(t,types){
  switch(t.k){
    case 'named':return t.name
    case 'lit':return JSON.stringify(t.v)
    case 'array':return describe(t.of,types)+'[]'
    case 'union':return t.of.map(x=>describe(x,types)).join(' | ')
    default:return t.k
  }
}
// Check value against t and return a copy that keeps only the declared fields.
function read(t,v,path,types){
  switch(t.k){
    case 'string':case 'number':case 'boolean':
      if(typeof v!==t.k||(t.k==='number'&&!Number.isFinite(v)))throw new ShapeError(path,'expected '+t.k+', got '+show(v))
      return v
    case 'null':if(v!==null)throw new ShapeError(path,'expected null, got '+show(v));return v
    case 'undefined':if(v!==undefined)throw new ShapeError(path,'expected nothing, got '+show(v));return v
    case 'unknown':return v
    case 'lit':if(v!==t.v)throw new ShapeError(path,'expected '+JSON.stringify(t.v)+', got '+show(v));return v
    case 'array':
      if(!Array.isArray(v))throw new ShapeError(path,'expected a list, got '+show(v))
      return v.map((x,i)=>read(t.of,x,path+'['+i+']',types))
    case 'tuple':
      if(!Array.isArray(v)||v.length!==t.of.length)throw new ShapeError(path,'expected a list of '+t.of.length+', got '+show(v))
      return t.of.map((x,i)=>read(x,v[i],path+'['+i+']',types))
    case 'record':{
      if(kind(v)!=='object')throw new ShapeError(path,'expected an object, got '+show(v))
      const out={}
      for(const [k,x] of Object.entries(v))if(k!=='__proto__')out[k]=read(t.of,x,path?path+'.'+k:k,types)
      return out
    }
    case 'object':case 'partial':{
      const fields=t.k==='partial'?expand(t.of,types).fields:t.fields
      if(kind(v)!=='object')throw new ShapeError(path,'expected an object, got '+show(v))
      const out={}
      for(const [k,f] of Object.entries(fields)){
        const at=path?path+'.'+k:k
        if(v[k]===undefined||!Object.hasOwn(v,k)){
          if(f.optional||t.k==='partial'||accepts(f.type,undefined,types))continue
          throw new ShapeError(at,'is missing')
        }
        out[k]=read(f.type,v[k],at,types)
      }
      return out
    }
    case 'all':{
      const merged=expand(t,types)
      return read(merged,v,path,types)
    }
    case 'union':{
      let first
      for(const x of t.of){try{return read(x,v,path,types)}catch(e){first??=e}}
      const objects=t.of.filter(x=>expandable(x,types))
      if(objects.length===1&&kind(v)==='object')throw first
      throw new ShapeError(path,'expected '+describe(t,types)+', got '+show(v))
    }
    case 'named':{
      const s=types[t.name]
      if(!s)throw new ShapeError(path,'no description of '+t.name)
      return read(s,v,path,types)
    }
    case 'rule':{
      const value=read(t.base,v,path,types)
      let ok=false
      try{ok=!!t.test(value)}catch{}
      if(!ok)throw new ShapeError(path,show(value)+' is not a valid '+t.name+' ('+t.rule+')')
      return value
    }
  }
  throw new ShapeError(path,'cannot read '+t.k)
}
const accepts=(t,v,types)=>{try{read(t,v,'',types);return true}catch{return false}}
const expandable=(t,types)=>t.k==='object'||t.k==='all'||(t.k==='named'&&types[t.name]&&expandable(types[t.name],types))
function expand(t,types){
  if(t.k==='object')return t
  if(t.k==='named')return expand(types[t.name],types)
  if(t.k==='partial')return expand(t.of,types)
  if(t.k==='all')return {k:'object',fields:Object.assign({},...t.of.map(x=>expand(x,types).fields))}
  throw new ShapeError('','cannot combine '+t.k+' with an object')
}
export function json(types,name){
  if(typeof types!=='object'||!types||!types[name])throw TypeError('json<Type>() reads its type when the program is compiled. Write it as json<Order>() with a type declared in the file or imported from your own files')
  const t={k:'named',name}
  return Object.freeze({
    check:value=>read(t,value,'',types),
    parse(text){
      let value
      try{value=JSON.parse(text)}catch(e){throw new ShapeError('',"not JSON: "+e.message)}
      return read(t,value,'',types)
    },
    stringify:(value,space)=>JSON.stringify(read(t,value,'',types),null,space),
    is:value=>accepts(t,value,types)
  })
}

// Flags whose names and types come from the defaults: flags({moons: 1, rings: false}, {short: {moons: "n"}}).
export function flags(defaults,options={}){
  const argv=options.args??hostArgs(),short=options.short??{},help=options.help??{}
  const byShort=Object.fromEntries(Object.entries(short).map(([k,s])=>[s,k]))
  const dash=k=>k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())
  const byLong=Object.fromEntries(Object.keys(defaults).map(k=>[dash(k),k]))
  const usage=()=>(options.usage??'Usage: program [options]')+'\n'+Object.entries(defaults).map(([k,v])=>{
    const s=short[k]?'-'+short[k]+', ':'    '
    const arg=typeof v==='boolean'?'':typeof v==='number'?' N':' TEXT'
    return '  '+s+'--'+dash(k)+arg+(help[k]?'   '+help[k]:'')+'   (default '+(typeof v==='string'?JSON.stringify(v):v)+')'
  }).join('\n')+'\n'
  const out={...defaults},rest=[]
  const fail=message=>{throw Object.assign(new Error(message+'\n'+usage()),{name:'FlagError'})}
  for(let i=0;i<argv.length;i++){
    const a=argv[i]
    if(a==='--'){rest.push(...argv.slice(i+1));break}
    if(a==='--help'||a==='-h'){getHost()?.write(usage());return exit(0)}
    let key,value
    if(a.startsWith('--')){
      const [name,given]=a.slice(2).split(/=(.*)/s,2)
      if(name.startsWith('no-')&&typeof defaults[byLong[name.slice(3)]]==='boolean'){out[byLong[name.slice(3)]]=false;continue}
      key=byLong[name];value=given
      if(!key)fail('Unknown flag --'+name)
    }else if(a.startsWith('-')&&a.length>1&&!/^-\d/.test(a)){
      key=byShort[a.slice(1)]
      if(!key)fail('Unknown flag '+a)
    }else{rest.push(a);continue}
    const type=typeof defaults[key]
    if(type==='boolean'){
      if(value===undefined)out[key]=true
      else if(['true','false'].includes(value))out[key]=value==='true'
      else fail('--'+dash(key)+' is on or off: write --'+dash(key)+' or --no-'+dash(key))
      continue
    }
    if(value===undefined){value=argv[++i];if(value===undefined)fail('--'+dash(key)+' needs a value')}
    if(type==='number'){
      const n=Number(value)
      if(value.trim()===''||!Number.isFinite(n))fail('--'+dash(key)+' takes a number, not '+JSON.stringify(value))
      out[key]=n
    }else out[key]=value
  }
  out._=rest
  return out
}
