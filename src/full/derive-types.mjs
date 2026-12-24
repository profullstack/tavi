// Compile time for the derive package: json<Order>() becomes json<Order>(__tavi_types(), "Order"), and a function
// at the end of the file describes Order and every type it uses. Types are read from the file's own declarations.
const ident=/[A-Za-z_$][\w$]*/y
function tokens(text){
  const out=[]
  for(let i=0;i<text.length;){
    const c=text[i]
    if(/\s/.test(c)){i++;continue}
    if(c==='/'&&text[i+1]==='/'){while(i<text.length&&text[i]!=='\n')i++;continue}
    if(c==='/'&&text[i+1]==='*'){const end=text.indexOf('*/',i+2);i=end<0?text.length:end+2;continue}
    if(c==='"'||c==="'"){let j=i+1;while(j<text.length&&text[j]!==c)j+=text[j]==='\\'?2:1;out.push({t:'str',v:JSON.parse('"'+text.slice(i+1,j).replaceAll('"','\\"').replace(/\\'/g,"'")+'"')});i=j+1;continue}
    if(/[0-9-]/.test(c)&&/[-0-9.]/.test(c)){const m=/-?\d+(\.\d+)?/y;m.lastIndex=i;const r=m.exec(text);if(r){out.push({t:'num',v:Number(r[0])});i+=r[0].length;continue}}
    ident.lastIndex=i
    const r=ident.exec(text)
    if(r){out.push({t:'id',v:r[0]});i+=r[0].length;continue}
    out.push({t:'p',v:c});i++
  }
  return out
}
export class DeriveError extends Error{}
function parseType(text,name){
  const ts=tokens(text);let i=0
  const peek=()=>ts[i],take=v=>ts[i]&&ts[i].v===v&&ts[i].t!=='str'?(i++,true):false
  const need=v=>{if(!take(v))throw new DeriveError(name+': expected '+v+(ts[i]?' near '+JSON.stringify(ts[i].v):' at the end'))}
  function type(){
    take('|');take('&')
    let parts=[inter()]
    while(take('|'))parts.push(inter())
    return parts.length===1?parts[0]:{k:'union',of:parts}
  }
  function inter(){
    const parts=[postfix()]
    while(take('&'))parts.push(postfix())
    return parts.length===1?parts[0]:{k:'all',of:parts}
  }
  function postfix(){
    let t=primary()
    while(peek()?.v==='['&&ts[i+1]?.v===']'){i+=2;t={k:'array',of:t}}
    return t
  }
  function primary(){
    const x=ts[i++]
    if(!x)throw new DeriveError(name+': the type ends too early')
    if(x.t==='str')return {k:'lit',v:x.v}
    if(x.t==='num')return {k:'lit',v:x.v}
    if(x.v==='(') {const t=type();need(')');return t}
    if(x.v==='['){const of=[];while(!take(']')){of.push(type());take(',')}return {k:'tuple',of}}
    if(x.v==='{'){
      const fields={}
      while(!take('}')){
        take('readonly')
        const key=ts[i++]
        if(!key||(key.t!=='id'&&key.t!=='str'))throw new DeriveError(name+': write each field as name: type')
        if(peek()?.v==='(')throw new DeriveError(name+'.'+key.v+': methods cannot be read from JSON')
        const optional=take('?')
        need(':')
        fields[key.v]={type:type(),optional}
        take(';')||take(',')
      }
      return {k:'object',fields}
    }
    if(x.t==='id'){
      if(x.v==='readonly')return postfix()
      if(['string','number','boolean','null','undefined','unknown','any','bigint'].includes(x.v)){
        if(x.v==='bigint')throw new DeriveError(name+': JSON has no bigint')
        return {k:x.v==='any'?'unknown':x.v}
      }
      if(x.v==='true'||x.v==='false')return {k:'lit',v:x.v==='true'}
      if(take('<')){
        const args=[type()];while(take(','))args.push(type());need('>')
        if((x.v==='Array'||x.v==='ReadonlyArray')&&args.length===1)return {k:'array',of:args[0]}
        if(x.v==='Record'&&args.length===2)return {k:'record',of:args[1]}
        if(x.v==='Partial'&&args.length===1)return {k:'partial',of:args[0]}
        throw new DeriveError(name+': cannot read '+x.v+'<...> from JSON. Write the type out')
      }
      if(x.v==='Date')throw new DeriveError(name+': JSON has no Date. Use string and new Date(value)')
      return {k:'named',name:x.v}
    }
    throw new DeriveError(name+': cannot read '+JSON.stringify(x.v)+' in a JSON type')
  }
  const t=type()
  if(i<ts.length)throw new DeriveError(name+': unexpected '+JSON.stringify(ts[i].v))
  return t
}
// Where each named type is declared in the source: type X = ..., interface X {...}, interface X extends A, B {...}.
function declarations(source){
  const found=new Map()
  const re=/(^|[\n;])[ \t]*(?:export[ \t]+)?(?:declare[ \t]+)?(type|interface)[ \t]+([A-Za-z_$][\w$]*)[ \t]*(<[^=>{]*>)?[ \t]*/g
  for(let m;(m=re.exec(source));){
    const [,,kind,name,generic]=m
    let i=m.index+m[0].length,ext=[]
    if(kind==='type'){if(source[i]!=='=')continue;i++}
    else{
      const e=/^extends\s+([^{]+)/.exec(source.slice(i))
      if(e){ext=e[1].split(',').map(s=>s.trim()).filter(Boolean);i+=e[0].length}
      if(source[i]!=='{')continue
    }
    // Read to the end of the declaration: balanced brackets, then a line break that does not continue the type.
    let depth=0,j=i
    for(;j<source.length;j++){
      const c=source[j]
      if(c==='"'||c==="'"){const q=c;j++;while(j<source.length&&source[j]!==q)j+=source[j]==='\\'?2:1;continue}
      if('({[<'.includes(c))depth++
      else if(')}]>'.includes(c)){depth--;if(kind==='interface'&&depth===0){j++;break}}
      else if(depth===0&&(c===';'))break
      else if(depth===0&&c==='\n'){
        const before=source.slice(i,j).trimEnd().at(-1),after=source.slice(j).trimStart()[0]
        if(before&&!'|&=:,'.includes(before)&&!'|&'.includes(after??''))break
      }
    }
    found.set(name,{kind,text:source.slice(i,j),ext,generic:!!generic})
  }
  return found
}
import {existsSync,readFileSync,statSync} from 'node:fs'
import {dirname,relative,resolve} from 'node:path'
import {refinements} from '../full.mjs'
const suffixes=['','.tavi','.ts','/index.tavi','/index.ts']
// The local names a file imports from its own modules: import { Order, Line as L } from "./orders.tavi".
function imports(source,file){
  const out=new Map()
  if(!file)return out
  for(const m of source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["'](\.{1,2}\/[^"']+)["']/g)){
    const base=resolve(dirname(file),m[2]),path=suffixes.map(x=>base+x).find(p=>existsSync(p)&&statSync(p).isFile())
    if(!path)continue
    for(const part of m[1].split(',')){
      const [remote,local=remote]=part.replace(/^\s*type\s+/,'').split(/\s+as\s+/).map(x=>x.trim())
      if(remote)out.set(local,{path,name:remote})
    }
  }
  return out
}
export function derives(source,rules=[],file=null){
  if(!/\bjson\s*</.test(source)||!/from\s*["'](tavi:)?derive["']/.test(source))return {code:source,calls:[]}
  const schemas={},calls=[],files=new Map()
  const context=(path,text,found)=>{
    if(files.has(path))return files.get(path)
    if(text===undefined){const r=refinements(readFileSync(path,'utf8'));text=r.code;found=r.rules}
    const ctx={id:path===file||!path?'':relative(dirname(file??path),path)+':',decls:declarations(text),rules:new Map(found.map(r=>[r.name,r])),imports:imports(text,path)}
    files.set(path,ctx)
    return ctx
  }
  const root=context(file,source,rules)
  // The key of a type in the table: its own name in this file, and file:name for a type from another file.
  const resolveName=(name,ctx,at)=>{
    if(ctx.rules.has(name)||ctx.decls.has(name))return {ctx,name,key:ctx.id+name}
    const imported=ctx.imports.get(name)
    if(imported)return resolveName(imported.name,context(imported.path),at)
    throw Object.assign(new DeriveError('Declare '+name+(ctx===root?' in this file, or import it from one of your files,':' in '+ctx.id.slice(0,-1))+' as a type or interface to read it from JSON'),{at})
  }
  const want=(name,ctx,at)=>{
    const found=resolveName(name,ctx,at)
    if(Object.hasOwn(schemas,found.key))return found.key
    schemas[found.key]=true
    const rule=found.ctx.rules.get(found.name)
    let t
    if(rule){
      let base
      try{base=parseType(rule.base,found.name)}catch(e){throw Object.assign(e,{at})}
      t={k:'rule',name:found.name,rule:rule.rule,base}
    }else{
      const d=found.ctx.decls.get(found.name)
      if(d.generic)throw Object.assign(new DeriveError(found.name+' has type parameters. Derive JSON for a type without them'),{at})
      try{t=parseType(d.text,found.name)}catch(e){throw Object.assign(e,{at})}
      if(d.ext.length)t={k:'all',of:[...d.ext.map(n=>({k:'named',name:n})),t]}
    }
    // Point every name the type uses at its key in the table.
    const visit=x=>{
      if(!x||typeof x!=='object')return
      if(x.k==='named'){x.name=want(x.name,found.ctx,at);return}
      if(x.base)visit(x.base)
      for(const v of [x.of,...Object.values(x.fields??{}).map(f=>f.type)].flat())visit(v)
    }
    visit(t)
    schemas[found.key]=t
    return found.key
  }
  const code=source.replace(/\bjson\s*<\s*([A-Za-z_$][\w$]*)\s*>\s*\(\s*(\)?)/g,(all,name,close,at)=>{
    // Leave comments and strings alone: a match after // on its line, or inside quotes, is not code.
    const line=source.slice(source.lastIndexOf('\n',at)+1,at)
    if(/\/\/|^\s*\*/.test(line)||(line.split('"').length%2===0)||(line.split("'").length%2===0)||(line.split('`').length%2===0))return all
    const key=want(name,root,at)
    calls.push({name,at})
    return 'json<'+name+'>(__tavi_types(), '+JSON.stringify(key)+(close?')':', ')
  })
  if(!calls.length)return {code:source,calls}
  const js=t=>t.k==='named'?'{k:"named",name:'+JSON.stringify(t.name)+'}'
    :t.k==='rule'?'{k:"rule",name:'+JSON.stringify(t.name)+',rule:'+JSON.stringify(t.rule)+',base:'+js(t.base)+',test:(self: any) => ('+t.rule+')}'
    :t.k==='object'?'{k:"object",fields:{'+Object.entries(t.fields).map(([k,f])=>JSON.stringify(k)+':{optional:'+f.optional+',type:'+js(f.type)+'}').join(',')+'}}'
    :t.of?'{k:'+JSON.stringify(t.k)+',of:'+(Array.isArray(t.of)?'['+t.of.map(js).join(',')+']':js(t.of))+'}'
    :JSON.stringify(t)
  const table=Object.entries(schemas).map(([k,t])=>JSON.stringify(k)+':'+js(t)).join(',')
  return {code:code+'\nfunction __tavi_types(): any { return {'+table+'} }\n',calls}
}
