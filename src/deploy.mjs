// tavi deploy and CI-backed tavi build. Both go through the c0mpute plugin,
// so they use the installed c0mpute CLI and account. Only loaded for these commands.
import {cpSync,existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync,appendFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {c0mpute,installed} from './c0mpute.mjs'

const job='tavi'
// One job that installs the released CLI and compiles on the builder. The file and
// flags arrive as variables, so the same job serves every tavi build in the project.
const table=`
[ci.jobs.${job}]
image = "node:22-bookworm"
run = ["curl -fsSL https://tavi.pit.world/install.sh | sh && PATH=\\"$HOME/.local/bin:$PATH\\" tavi build \\"$TAVI_BUILD_FILE\\" $TAVI_BUILD_ARGS --local --out out"]
outputs = ["out"]
`
const hasJob=text=>new RegExp('^\\[ci\\.jobs\\.'+job+'\\]\\s*$','m').test(text)

// Where this build should run. A CI job, --local and a project with no tavi job all build here.
export function buildMode(args,env=process.env,cwd=process.cwd()){
  if(args.includes('--local')||env.C0MPUTE_CI||env.CI)return 'local'
  if(args.includes('--ci'))return 'ci'
  const file=join(cwd,'c0mpute.toml')
  return existsSync(file)&&hasJob(readFileSync(file,'utf8'))?'ci':'local'
}

// Add the build job to ./c0mpute.toml once. Returns true when the file changed.
export function initCi(cwd=process.cwd()){
  const file=join(cwd,'c0mpute.toml')
  const text=existsSync(file)?readFileSync(file,'utf8'):''
  if(hasJob(text))return false
  if(text)appendFileSync(file,(text.endsWith('\n')?'':'\n')+table)
  else writeFileSync(file,'[ci]\nimage = "node:22-bookworm"\ntimeout_secs = 900\n'+table)
  return true
}

// Compile on a c0mpute builder and bring the result back into dest.
export function ciBuild(file,args,dest){
  if(!installed())throw Error('tavi build runs on c0mpute CI in this project. Install the c0mpute CLI, or pass --local to compile here.')
  if(initCi())console.error('Added [ci.jobs.'+job+'] to c0mpute.toml. Commit it with the project.')
  const flags=[]
  for(let i=0;i<args.length;i++){
    if(args[i]==='--out'){i++;continue}
    if(args[i]!=='--ci')flags.push(args[i])
  }
  if(flags.some(f=>!/^--[a-z0-9-]+$/.test(f)))throw Error('Unsupported build option for c0mpute CI. Pass --local to compile here.')
  if(!/^[\w./-]+$/.test(file)||file.startsWith('/')||file.split('/').includes('..'))throw Error('Build a file inside the project by its relative path, or pass --local.')
  const tmp=mkdtempSync(join(tmpdir(),'tavi-ci-'))
  try{
    const r=c0mpute(['ci','run','--job',job,'--artifacts',tmp,'-e','TAVI_BUILD_FILE='+file,'-e','TAVI_BUILD_ARGS='+flags.join(' ')],{stdio:['ignore',2,2]})
    if(r.status!==0)throw Error('c0mpute CI build failed. Run c0mpute ci run --job '+job+' for details, or pass --local to compile here.')
    const made=[join(tmp,job,'out'),join(tmp,job)].find(dir=>existsSync(join(dir,'kernel.c')))
    if(!made)throw Error('c0mpute CI returned no build output. Check outputs for [ci.jobs.'+job+'] in c0mpute.toml.')
    cpSync(made,dest,{recursive:true})
    process.exitCode=0
    return join(dest,'app')
  }finally{rmSync(tmp,{recursive:true,force:true})}
}

// A site name c0mpute hosting accepts: 1-63 of a-z, 0-9 and '-'.
export function siteName(file,given){
  let name=given
  if(!name){
    const dir=dirname(resolve(file)),config=join(dir,'tavi.json')
    name=existsSync(config)?JSON.parse(readFileSync(config,'utf8')).name:''
    name=String(name||basename(dir)).toLowerCase().replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'')
  }
  if(!/^[a-z0-9-]{1,63}$/.test(name))throw Error('Pass --name with 1 to 63 of a-z, 0-9 and -')
  return name
}

export function deployOptions(args){
  const opts={domains:[],dry:false}
  for(let i=0;i<args.length;i++){
    const flag=args[i]
    const value=()=>{if(!args[i+1]||args[i+1].startsWith('-'))throw Error('Missing value for '+flag);return args[++i]}
    if(flag==='--name')opts.name=value()
    else if(flag==='--domain')opts.domains.push(value())
    else if(flag==='--out')opts.out=value()
    else if(flag==='--dry-run')opts.dry=true
    else throw Error('Usage: tavi deploy [FILE.tavi] [--name NAME] [--domain DOMAIN]... [--out DIR] [--dry-run]')
  }
  return opts
}

// Publish the built web app as a static site on c0mpute hosting.
export function deploy(dir,name,opts){
  const command=['hosting','publish','--name',name,...opts.domains.flatMap(d=>['--domain',d]),dir]
  if(opts.dry){console.log('c0mpute '+command.join(' '));return}
  if(!installed())throw Error('tavi deploy publishes with the c0mpute CLI. Install it and make sure it is on PATH.')
  c0mpute(command)
}
