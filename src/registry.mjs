// Git registries: a registry is any Git repository with NAME.tavi or NAME/index.tavi
// at its root. tavi install reads a module from one and pins the commit.
// tavi publish commits a module to one and pushes. Only loaded for these commands.
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {inspectModule} from './compiler.mjs'
import {modules} from './modules.mjs'
import {signedIn} from './login.mjs'

const namePattern=/^[a-z][a-z0-9_-]{0,62}$/
// Only transports that cannot run a command. ext:: and option-like values are refused.
const urlPattern=/^(https:\/\/|ssh:\/\/|c0mpute:\/\/|file:\/\/\/|git@[\w.-]+:|\/)[^\s#]+$/
export const isRegistry=url=>urlPattern.test(url)&&!/^https:\/\/.*\.tavi$/.test(url)

// The public registry, a c0mpute Git repository. Anyone can read it.
export const defaultRegistry='https://gateway.c0mpute.com/git/0757886f2033d8037a8ff7d99641727c0f0bd9f4ef5da174f59039dbc4f4346c/tavi-modules.git'
// The registry for bare names: TAVI_REGISTRY, then "registry" in tavi.json, then the public one.
export function registryOf(config,env=process.env,fallback=defaultRegistry){
  const url=env.TAVI_REGISTRY||config?.registry||fallback
  if(url&&!isRegistry(url))throw Error('Use a Git URL for the registry: https, ssh, c0mpute or an absolute path')
  return url
}

// The address others install from. A c0mpute repo is public over HTTPS at any gateway.
export function installUrl(url){
  const m=/^c0mpute:\/\/([a-f0-9]{64})\/([a-z0-9-]{1,59})$/.exec(url)
  return m?'https://gateway.c0mpute.com/git/'+m[1]+'/'+m[2]+'.git':url
}

function git(args,cwd,allowFail=false){
  const r=spawnSync('git',args,{cwd,encoding:'buffer',maxBuffer:1<<24,timeout:120000,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0'},stdio:['ignore','pipe','pipe']})
  if(r.error?.code==='ENOENT')throw Error('Install git and make sure it is on PATH.')
  if(r.error)throw r.error
  if(r.status!==0&&!allowFail){
    const text=r.stderr.toString().trim().split('\n').slice(-3).join('\n')
    throw Error('git '+args[0]+' failed\n'+text+(/remote helper|remote-c0mpute/.test(text)?'\nRun c0mpute git install-helper for c0mpute:// addresses.':''))
  }
  return r
}

// A shallow clone is quickest. Plain HTTP hosts such as a c0mpute gateway need a full one.
function clone(url,dir,extra=[]){
  if(git(['clone','--quiet','--depth','1',...extra,'--',url,dir],undefined,true).status===0)return
  rmSync(dir,{recursive:true,force:true})
  git(['clone','--quiet',...extra,'--',url,dir])
}

export function moduleFrom(bytes){
  if(bytes.length>65536)throw Error('Package exceeds 64 KiB')
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
  return {sha256:createHash('sha256').update(bytes).digest('hex'),source,exports:inspectModule(source)}
}

function parse(spec){
  const at=spec.lastIndexOf('#'),url=spec.slice(0,at),name=spec.slice(at+1)
  if(at<1||!isRegistry(url))throw Error('Use REGISTRY#NAME with a Git URL: https, ssh, c0mpute or an absolute path')
  if(!namePattern.test(name))throw Error('Use a package name of a-z, 0-9, _ and -')
  return {url,name}
}

// Read NAME from a registry, at its newest commit or at a pinned one.
export function fetchModule(spec,commit){
  const {url,name}=parse(spec)
  if(commit&&!/^[a-f0-9]{40,64}$/.test(commit))throw Error('Invalid commit for '+name)
  const tmp=mkdtempSync(join(tmpdir(),'tavi-registry-'))
  try{
    if(commit)git(['clone','--quiet','--no-checkout','--',url,tmp])
    else clone(url,tmp,['--no-checkout'])
    const at=commit??git(['rev-parse','HEAD'],tmp).stdout.toString().trim()
    let bytes
    for(const path of [name+'.tavi',name+'/index.tavi']){
      const r=git(['show',at+':'+path],tmp,true)
      if(r.status===0){bytes=r.stdout;break}
    }
    if(!bytes)throw Error('No package '+name+' in '+url+(commit?' at '+commit.slice(0,12):''))
    return {name,git:url,commit:at,...moduleFrom(bytes)}
  }finally{rmSync(tmp,{recursive:true,force:true})}
}

const usage='Usage: tavi publish FILE.tavi [--to GIT_URL] [--dry-run]\n'+
  '  Commits the module to a Git registry and pushes. The registry is --to, TAVI_REGISTRY or "registry" in tavi.json.\n'+
  '  Sign in first with tavi login c0mpute.'

// Publishing needs a signed-in c0mpute account. The c0mpute CLI holds the session.
function account(env){
  try{return signedIn('c0mpute',env)}catch(e){return false}
}

export function publishModule(file,args,config,env=process.env){
  let to,dry=false
  for(let i=0;i<args.length;i++){
    if(args[i]==='--dry-run')dry=true
    else if(args[i]==='--to'&&args[i+1])to=args[++i]
    else throw Error(usage)
  }
  const path=resolve(file),base=basename(path)
  const name=base==='index.tavi'?basename(dirname(path)):base.replace(/\.tavi$/,'')
  if(!namePattern.test(name))throw Error('Name the file NAME.tavi or NAME/index.tavi with a-z, 0-9, _ and -')
  if(modules.some(m=>m.name===name))throw Error(name+' is a bundled package. Choose another name.')
  if(!existsSync(path))throw Error('No such file '+file)
  const bytes=readFileSync(path),module=moduleFrom(bytes)
  const url=to??registryOf(config,env,'')
  if(!url)throw Error('Choose a registry you can push to with --to GIT_URL, TAVI_REGISTRY or "registry" in tavi.json.\n'+usage)
  if(!isRegistry(url))throw Error(usage)
  const install='tavi install '+installUrl(url)+'#'+name
  console.log(name+'  sha256:'+module.sha256+'\nexports '+module.exports.join(', '))
  const signed=account(env)
  if(dry){console.log((signed?'Signed in to c0mpute':'Signed out. Run tavi login c0mpute before publishing')+'\nWould publish to '+url+'\n'+install);return}
  if(!signed)throw Error('Sign in before publishing. Run tavi login c0mpute.')
  const tmp=mkdtempSync(join(tmpdir(),'tavi-publish-'))
  try{
    clone(url,tmp)
    const dest=existsSync(join(tmp,name,'index.tavi'))?join(tmp,name,'index.tavi'):join(tmp,name+'.tavi')
    writeFileSync(dest,bytes)
    git(['add','--',dest],tmp)
    if(git(['diff','--cached','--quiet'],tmp,true).status===0){
      console.log('Already published at '+git(['rev-parse','HEAD'],tmp).stdout.toString().trim()+'\n'+install)
      return
    }
    const who=git(['config','user.email'],tmp,true).status===0?[]:['-c','user.name=tavi publish','-c','user.email=tavi@localhost']
    git([...who,'commit','--quiet','-m','Publish '+name],tmp)
    const branch=git(['symbolic-ref','--short','HEAD'],tmp).stdout.toString().trim()
    git(['push','--quiet','origin','HEAD:refs/heads/'+branch],tmp)
    console.log('Published '+name+' at '+git(['rev-parse','HEAD'],tmp).stdout.toString().trim()+'\n'+install)
  }finally{rmSync(tmp,{recursive:true,force:true})}
}
