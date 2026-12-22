import {isScript,deviceSource} from './js-entry.mjs'
import {modules} from './modules.mjs'
import {packageName} from './compiler.mjs'
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
export function project(dir=process.cwd()){
  dir=resolve(dir)
  for(;;){
    const file=resolve(dir,'tavi.json')
    let config
    try{config=JSON.parse(readFileSync(file,'utf8'))}
    catch(e){
      if(e.code!=='ENOENT') throw Error('Cannot read '+file+' ('+e.message+')')
      if(dir===dirname(dir)) return {file:resolve('tavi.json'),config:{dependencies:{}}}
      dir=dirname(dir)
      continue
    }
    if(!config || typeof config!=='object'||Array.isArray(config))throw Error('Invalid '+file)
    config.dependencies??={}
    if(typeof config.dependencies!=='object'||Array.isArray(config.dependencies))throw Error('Invalid dependencies in '+file)
    return {file,config}
  }
}
export async function packages(command,args){
  if(command==='uninstall')command='remove'
  if(args[0]==='plugin'&&['add','install','remove'].includes(command))args=args.slice(1)
  // A scoped npm name has its own @, so the version is whatever follows the last one.
  args=args.map(spec=>{
    const at=spec.lastIndexOf('@'),name=at>0?spec.slice(0,at):spec
    return /^(https:|ssh:|c0mpute:|file:|git@|\/)/.test(spec)||spec.includes('#')?spec:packageName(name)+(at>0?spec.slice(at):'')
  })
  const [query='']=args
  if(command==='search'){
    const results=modules.filter(m=>[m.name,m.description,...m.exports].join(' ').toLowerCase().includes(query.toLowerCase()))
    for(const m of results)console.log(m.name+'@'+m.version+'  '+m.description)
    if(!results.length)console.log('No matching bundled packages.')
    return
  }
  if(command==='info'){
    const m=modules.find(m=>m.name===query)
    if(!m)throw Error('Try tavi search for bundled packages')
    console.log(m.name+'@'+m.version+'  '+m.description+'\n'+m.exports.join(', ')+'\n'+
      (m.categories?'\n'+Object.entries(m.categories).map(([group,names])=>group+': '+names.join(', ')).join('\n')+'\n':'')+(m.audiences?'\nAudiences: '+m.audiences.join(', ')+'\n':'')+'\n'+m.example)
    return
  }
  const {config,file}=project()
  const deps=config.dependencies
  if(command==='list'){
    console.log(Object.entries(deps).map(([name,v])=>typeof v==='string'?name+'@'+v:name+'  '+(v.git?v.git+'#'+name+'  commit:'+v.commit:v.url)+'  sha256:'+v.sha256).join('\n')||'No project pins. Use tavi search for bundled packages.')
    return
  }
  if(!args.length){
    if(command!=='install')throw Error('Specify a package name')
    for(const [name,dep] of Object.entries(deps)){
      if(typeof dep==='string')builtin(name+'@'+dep)
      else{
        const path=cache(file,dep)
        if(!existsSync(path)){
          const result=dep.git?(await import('./registry.mjs')).fetchModule(dep.git+'#'+name,dep.commit):await download(dep.url)
          if(result.sha256!==dep.sha256)throw Error('SHA-256 mismatch for '+name)
          save(file,result)
        }
        load(file,name,dep)
      }
    }
    console.log('Verified '+Object.keys(deps).length+' dependencies')
    return
  }
  const fetched=[]
  for(const spec of args){
    if(command==='remove'){
      if(!Object.hasOwn(deps,spec))throw Error('No version pin for '+spec)
      delete deps[spec]
    }else if(spec.includes(':')||spec.startsWith('/')||remote(spec)){
      const registry=spec.includes('#')||!spec.includes(':')?await import('./registry.mjs'):null
      const result=registry?registry.fetchModule(spec.includes('#')?spec:registry.registryOf(config)+'#'+spec):await download(spec)
      const {name,url,sha256,source}=result
      const bundled=modules.find(m=>m.name===name)
      if(bundled){
        if(bundled.source!==source)throw Error('Cannot replace bundled package '+name)
        deps[name]=bundled.version
      }else{
        if(Object.hasOwn(deps,name)&&deps[name]?.sha256!==sha256)
          throw Error('Conflicting source for '+name+'. Remove its pin first.')
        deps[name]=result.git?{git:result.git,commit:result.commit,sha256}:{url,sha256}
        fetched.push(result)
      }
    }else{
      const m=builtin(spec)
      deps[m.name]=m.version
    }
  }
  for(const result of fetched)save(file,result)
  const tmp=file+'.'+process.pid+'.tmp'
  writeFileSync(tmp,JSON.stringify(config,null,2)+'\n',{flag:'wx'})
  renameSync(tmp,file)
  console.log('Updated '+file)
  for(const m of fetched)console.log('import { '+m.exports.join(', ')+' } from "'+m.name+'"')
}
import {createHash} from 'node:crypto'
import {compile,inspectModule} from './compiler.mjs'
const digest=data=>createHash('sha256').update(data).digest('hex')
// A bare name that is not bundled comes from the Git registry.
function remote(spec){
  return /^[a-z][a-z0-9_-]{0,62}$/.test(spec)&&!modules.some(m=>m.name===spec)
}
function builtin(spec){
  if(spec==='ui@0.1.0')return {...modules.find(m=>m.name==='ui'),version:'0.1.0'}
  const m=modules.find(m=>m.name===spec||m.name+'@'+m.version===spec)
  if(!m)throw Error('Unavailable package '+spec+'. Run tavi search.')
  return m
}
function cache(file,dep){
  if(!/^[a-f0-9]{64}$/.test(dep?.sha256))throw Error('Invalid package digest')
  return resolve(dirname(file),'.tavi','modules',dep.sha256+'.tavi')
}
function save(file,result){
  const path=cache(file,result)
  mkdirSync(dirname(path),{recursive:true})
  if(!existsSync(path))writeFileSync(path,result.source,{flag:'wx'})
  if(digest(readFileSync(path))!==result.sha256)throw Error('Cached package content changed')
}
function load(file,name,dep){
  const path=cache(file,dep)
  if(!existsSync(path))throw Error('Run tavi install to restore '+name)
  const bytes=readFileSync(path)
  if(digest(bytes)!==dep.sha256)throw Error('SHA-256 mismatch for '+name)
  const source=bytes.toString('utf8')
  return {name,source,exports:inspectModule(source)}
}
async function download(spec){
  const url=new URL(spec)
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)
    throw Error('Use a public HTTPS .tavi URL without credentials, query or fragment')
  const parts=url.pathname.split('/')
  const base=parts.at(-1)
  const name=base==='index.tavi'?parts.at(-2):base.replace(/\.tavi$/,'')
  if(!base.endsWith('.tavi')||!/^[a-z][a-z0-9_-]{0,62}$/.test(name))throw Error('Use a package URL ending in name.tavi or name/index.tavi')
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'})
  if(!response.ok)throw Error('Package download failed (HTTP '+response.status+')')
  const partsOut=[]
  let size=0
  for await(const part of response.body){
    size+=part.length
    if(size>65536)throw Error('Package exceeds 64 KiB')
    partsOut.push(part)
  }
  const bytes=Buffer.concat(partsOut)
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
  return {name,url:url.href,sha256:digest(bytes),source,exports:inspectModule(source)}
}
export function compileProject(file,allowStats=false){
  const p=project(dirname(file)),deps=p.config.dependencies
  let source=readFileSync(file,'utf8')
  if(isScript(file)){
    source=deviceSource(file,source)
    if(source===null)throw Error('Expected a device entry. Import from "tavi:ui" or run tavi new ts to start.')
  }
  return compile(source,deps,name=>Object.hasOwn(deps,name)?load(p.file,name,deps[name]):null,allowStats)
}
