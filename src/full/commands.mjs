import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,readdirSync,statSync} from 'node:fs'
import {join,relative,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {loadFull,prepare,runFull,hookNode} from '../full.mjs'
import {project} from '../packages.mjs'

function outputDir(args){
  const at=args.indexOf('--out')
  if(at<0)return resolve('out')
  if(!args[at+1]||args[at+1].startsWith('-'))throw Error('Use --out DIR')
  return resolve(args[at+1])
}
export async function fullCommand(command,file,full,args){
  if(command==='check'){
    const {check}=await import('./check.mjs')
    return check(full,args)
  }
  if(command==='run'){
    let input
    const own=[...args]
    while(own.length&&own[0]!=='--'){
      const [flag,value]=own
      if(['--plain','--native','--static'].includes(flag)){own.shift();continue}
      if(!['--input','--input-file','--hex'].includes(flag))break
      if(value===undefined)throw Error('Missing value for '+flag)
      if(flag==='--hex'&&!/^(?:[0-9a-f]{2})*$/i.test(value))throw Error('Use --hex HEX, two digits per byte')
      input=new Uint8Array(flag==='--input'?Buffer.from(value):flag==='--hex'?Buffer.from(value,'hex'):readFileSync(value))
      own.splice(0,2)
    }
    if(own[0]==='--')own.shift()
    return runFull(full,own,input)
  }
  const build=await import('./build.mjs'),out=outputDir(args)
  if(command==='deploy'){
    const {deploy,deployOptions,siteName}=await import('../deploy.mjs')
    const opts=deployOptions(args),name=siteName(file,opts.name)
    return deploy(build.webApp(full,join(resolve(opts.out??'out'),'web')),name,opts)
  }
  if(command==='web')return console.log(build.webApp(full,join(out,'web')))
  if(command==='build'){
    const {buildMode,ciBuild}=await import('../deploy.mjs')
    if(buildMode(args)==='ci')return console.log(ciBuild(file,args,out))
    const at=args.indexOf('--engine'),engine=at<0?undefined:args[at+1]
    if(at>=0&&!['native','node'].includes(engine))throw Error('Use --engine native or --engine node')
    const result=build.executable(full,out,{engine,flags:['--static','--native'].filter(f=>args.includes(f)).map(f=>f==='--native'?'-march=native':'-static')})
    if(result.node){
      const {packageNode}=await import('../javascript.mjs')
      if(engine!=='node')console.error(full.reasons.length?'Building with Node inside, because the program uses '+full.reasons.slice(0,4).join(', ')+'.':'Building with Node inside on this system.')
      return packageNode(result.code,out)
    }
    return console.log(result.exe)
  }
  if(command==='export'){
    const {exportFull}=await import('../platforms.mjs')
    return exportFull(full,out,build)
  }
}

const isTest=text=>/\btest\s*\(/.test(text)&&/from\s*["'](tavi:)?test["']/.test(text)
function find(path,explicit=true){
  if(!existsSync(path))throw Error('No such file or folder: '+path)
  if(!statSync(path).isDirectory())return explicit||isTest(readFileSync(path,'utf8'))?[path]:[]
  return readdirSync(path,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1).flatMap(e=>
    e.name.startsWith('.')||['node_modules','out','apps','vendor'].includes(e.name)||e.isSymbolicLink()?[]
      :e.isDirectory()?find(join(path,e.name),false):/\.(tavi|ts|js|mjs)$/.test(e.name)?find(join(path,e.name),false):[])
}
// Whether tavi test with no file has something of yours to run: a project, or test files in this folder.
export const hasTests=dir=>existsSync(project(dir).file)||readdirSync(dir,{withFileTypes:true}).some(e=>e.isFile()&&/\.(tavi|ts|js|mjs)$/.test(e.name)&&isTest(readFileSync(join(dir,e.name),'utf8')))
function changedFiles(dir){
  const git=(...a)=>{
    const r=spawnSync('git',a,{cwd:dir,encoding:'utf8'})
    if(r.status!==0)throw Error('tavi test --changed needs a Git repository: '+(r.stderr.trim()||'git failed'))
    return r.stdout.split('\n').filter(Boolean)
  }
  const top=git('rev-parse','--show-toplevel')[0]
  return new Set([...git('diff','--name-only','HEAD'),...git('ls-files','--others','--exclude-standard')].map(f=>resolve(top,f)))
}
export async function testCommand(args){
  const options={filter:'',runs:100,seed:undefined},paths=[]
  let changed=false
  for(let i=0;i<args.length;i++){
    if(args[i]==='--changed'){changed=true;continue}
    const [,key]=/^--(filter|runs|seed)$/.exec(args[i])??[]
    if(!key){if(args[i].startsWith('-'))throw Error('Usage: tavi test [FILE | DIRECTORY]... [--changed] [--filter TEXT] [--runs N] [--seed N]');paths.push(args[i]);continue}
    const value=args[++i]
    if(value===undefined||key!=='filter'&&!/^\d+$/.test(value))throw Error('Use --'+key+(key==='filter'?' TEXT':' NUMBER'))
    options[key]=key==='filter'?value:Number(value)
  }
  const seed=options.seed??(Math.random()*2**32>>>0)
  const root=project().file,base=existsSync(root)?resolve(root,'..'):process.cwd()
  let files=[...new Set((paths.length?paths.flatMap(p=>find(resolve(p))):find(base)))]
  if(!files.length)throw Error('No tests found. Import test from "test" and call test("name", () => { ... })')
  if(changed){
    // Only the test files that are, or import, a file changed since the last commit.
    const touched=changedFiles(base),all=files.length
    files=files.filter(file=>{
      try{return loadFull(file).graph.some(m=>touched.has(m.file))}catch{return true}
    })
    console.log(files.length+' of '+all+' test files touch what changed since the last commit')
    if(!files.length){console.log('PASS • nothing to run');return}
  }
  hookNode()
  let passed=0,failed=0
  for(const file of files){
    const shown=relative(process.cwd(),file)
    console.log(shown)
    try{
      const full=loadFull(file),runtime=await prepare(full,[])
      const {runTests,registered}=await import('./test.js')
      // The file's own output is not part of the report, and its input is empty.
      const quiet={sink:()=>{},input:'',services:{},reads:0}
      await runtime.within(quiet,()=>import(pathToFileURL(file).href))
      if(!registered().length)console.log('  no tests')
      const result=await runtime.within(quiet,()=>runTests({...options,seed,report(r){
        console.log((r.ok?'  ok    ':'  FAIL  ')+r.name+(r.ok&&r.cases?' ('+r.cases+' cases)':''))
        if(r.ok)return
        const e=r.error,at=String(e?.stack??'').split('\n').find(l=>l.includes(pathToFileURL(file).pathname)&&/:\d+:\d+/.test(l))?.match(/:(\d+):\d+\)?$/)?.[1]
        console.log(('        '+(e?.message??e)).replaceAll('\n','\n        ')+(at?'\n        at '+shown+':'+at:''))
        if(r.values)console.log('        smallest failing input: '+(r.values.join(', ')||'none')+'\n        failed after '+r.cases+' cases, repeat with --seed '+r.seed)
      }}))
      passed+=result.passed;failed+=result.failed
    }catch(e){failed++;console.log('  FAIL  '+(e?.message??e))}
  }
  console.log((failed?'FAIL':'PASS')+' • '+passed+' passed'+(failed?', '+failed+' failed':''))
  if(failed)process.exitCode=1
}
