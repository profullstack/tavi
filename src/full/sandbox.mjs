// Run a full-language program for a stranger: tavi_run on the hosted MCP server and the Playground.
// The program runs in QuickJS compiled to WebAssembly. It has no network and no files outside its own folder,
// cannot build code from strings, and is stopped at a time, memory and output limit.
import {closeSync,copyFileSync,fstatSync,mkdtempSync,openSync,readFileSync,readSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {emit,loadText,packageModule,runtimePath} from '../full.mjs'
const wasm=new URL('../vendor/quickjs/qjs-wasi.wasm',import.meta.url)
let engine
const runtimeFiles=['runtime.js','stl.js','effects.js','tasks.js','verify.js','test.js','derive.js','qjs-shims.js','host-wasi.js']
const env=(name,fallback)=>Number(process.env[name])>0?Number(process.env[name]):fallback
let running=0
export class SandboxError extends Error{}
export async function runSandboxed(source,input='',options={}){
  const timeout=options.timeoutMs??env('TAVI_SANDBOX_MS',5000)
  const memory=options.memoryKb??env('TAVI_SANDBOX_KB',49152)
  const limit=options.outputBytes??env('TAVI_SANDBOX_OUTPUT',65536)
  if(running>=(options.concurrency??env('TAVI_SANDBOX_CONCURRENCY',2)))throw new SandboxError('Busy running other programs. Try again in a few seconds.')
  const full=loadText(source)
  engine??=new WebAssembly.Module(readFileSync(wasm))
  running++
  const dir=mkdtempSync(join(tmpdir(),'tavi-run-'))
  try{
    const packages=new Set(full.entry.imports.filter(i=>i.kind==='package').map(i=>i.pkg))
    for(const pkg of packages)writeFileSync(join(dir,'package-'+pkg+'.js'),packageModule(pkg,n=>'./'+n))
    for(const name of runtimeFiles)copyFileSync(runtimePath(name),join(dir,name))
    writeFileSync(join(dir,'program.js'),emit(full.entry,{at:n=>'./'+n,resolveImport:i=>'./package-'+i.pkg+'.js'}))
    let shell=''
    if(full.meta.page)shell=(await import('./build.mjs')).shell(full,{live:false})
    writeFileSync(join(dir,'main.js'),"import {use,lockdown} from './host-wasi.js'\nimport {setUI,context,getHost,page} from './runtime.js'\n"+
      "use()\nsetUI("+JSON.stringify({...full.meta.ui,css:undefined,footer:undefined})+")\n"+
      (full.meta.page?'const outputs=[]\ncontext().sink=o=>outputs.push(o)\n':'')+"lockdown()\nawait import('./program.js')\n"+
      (full.meta.page?'context().sink=null\ngetHost().write(page('+JSON.stringify(shell)+',outputs))\n':''))
    writeFileSync(join(dir,'.input'),input)
    writeFileSync(join(dir,'.output'),'')
    const stdin=openSync(join(dir,'.input'),'r'),stdout=openSync(join(dir,'.output'),'a')
    let stopped=null
    const exit=await new Promise((resolve,reject)=>{
      const worker=new Worker(new URL('./sandbox-worker.mjs',import.meta.url),{
        workerData:{module:engine,dir,stdin,stdout,args:['--memory-limit',String(memory),'--stack-size','1024','/run/main.js']},
        resourceLimits:{maxOldGenerationSizeMb:32}})
      const stop=why=>{stopped??=why;worker.terminate()}
      // Both timers end with the run, before the files they look at are closed.
      const clock=setTimeout(()=>stop('time'),timeout)
      // QuickJS reports running out of memory and then waits for its limit, so look for the message in what it wrote.
      let seen=0
      const watch=setInterval(()=>{
        const size=fstatSync(stdout).size
        if(size>limit)return stop('output')
        if(size===seen)return
        const tail=Buffer.alloc(Math.min(256,size)),fd=openSync(join(dir,'.output'),'r')
        readSync(fd,tail,0,tail.length,size-tail.length)
        closeSync(fd)
        seen=size
        if(tail.includes('InternalError: out of memory'))stop('memory')
      },20)
      const done=fn=>value=>{clearTimeout(clock);clearInterval(watch);fn(value)}
      worker.once('message',done(m=>resolve(m.exit)))
      worker.once('error',done(reject))
      worker.once('exit',done(()=>resolve(null)))
    }).finally(()=>{closeSync(stdin);closeSync(stdout)})
    const fd=openSync(join(dir,'.output'),'r'),buffer=Buffer.alloc(limit+1)
    const size=readSync(fd,buffer,0,limit+1,0)
    closeSync(fd)
    let text=new TextDecoder().decode(buffer.subarray(0,Math.min(size,limit))).replaceAll('/run/','')
    if(size>limit||stopped==='output')text+='\n[Output stopped at '+limit+' bytes]'
    if(stopped==='memory')text+=(text&&!text.endsWith('\n')?'\n':'')+'[Stopped at the '+Math.round(memory/1024)+' MiB memory limit]'
    if(stopped==='time')text+=(text&&!text.endsWith('\n')?'\n':'')+'[Stopped after '+timeout/1000+' s]'
    return {text:text.replace(/\n+$/,''),exit:stopped?null:exit,stopped,ok:!stopped&&exit===0}
  }finally{running--;rmSync(dir,{recursive:true,force:true})}
}
