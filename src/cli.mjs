#!/usr/bin/env node
import {web,androidFields} from './platforms.mjs'
import {loadProgram,packages} from './packages.mjs'
import {streamable} from './reductions.mjs'
import {native} from './native.mjs'
import {wasm} from './wasm.mjs'
import {readFileSync,writeFileSync,cpSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve,basename} from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
const root=fileURLToPath(new URL('../',import.meta.url))
let [command,file,...args]=process.argv.slice(2)
if(command==='-m'&&file==='mcp'){command='mcp';file=args.shift()}
if(command==='-m'&&file==='cli'){
  command='run'
  file=join(root,'modules/cli/example.tavi')
  args.unshift('--')
}
if((command==='-m'&&file==='hqtui'&&args[0]==='stats')||(command==='demo'&&file==='stats')){
  if(command==='-m')args.shift()
  command='run'
  file=join(root,'examples/machine.tavi')
  if(args.length===1&&args[0]==='--source'){
    process.stdout.write(readFileSync(file))
    process.exit(0)
  }
}else if(command==='-m'&&file==='hqtui'&&!args.includes('--help')){
  command='run'
  file=args[0]&&!args[0].startsWith('-')?args.shift():join(root,'modules/hqtui/example.tavi')
  args.push('--hqtui')
}
function build(out,ir,options=args){
  mkdirSync(out,{recursive:true})
  const c=native(ir)
  writeFileSync(join(out,'kernel.c'),c)
  cpSync(join(root,'src/kernel.h'),join(out,'kernel.h'))
  const exe=join(out,process.platform==='win32'?'app.exe':'app')
  const flags=['-std=c11','-O3','-ffp-contract=off','-DTAVI_INPUT='+Number(!!ir.input),'-I',out,join(out,'kernel.c'),join(root,ir.stats?'src/machine.c':'src/main.c'),'-o',exe]
  if(ir.stats)flags.push('-I',join(root,'src'),'-DTAVI_STATS=1')
  if(ir.ui.charts)flags.push('-DTAVI_CHARTS=1')
  if(ir.ui.page)flags.push('-DTAVI_HTML=1')
  if(ir.cli)flags.push('-DTAVI_CLI=1','-DTAVI_VERSION='+JSON.stringify(JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version))
  if(ir.input==='string') flags.push('-DTAVI_TEXT=1')
  if(ir.stats||options.includes('--hqtui')||(!options.includes('--plain')&&ir.outputs.some(o=>o.widget&&o.widget!=='bar'))){
    const hq=join(root,'src/vendor/hqtui')
    flags.push('-DTAVI_HQTUI=1','-I',join(hq,'include'),join(root,'src/dashboard.c'),
      ...['buffer','color','diff','layout','surface','theme','unicode'].map(n=>join(hq,'src',n+'.c')),'-lm')
  }
  if(ir.code.some(r=>['sqrt','floor','ceil','trunc','%'].includes(r.op)))flags.push('-lm')
  if(options.includes('--static')) flags.push('-static')
  if(options.includes('--native')) flags.push('-march=native')
  if(streamable(ir)&&!options.includes('--hqtui'))flags.push('-DTAVI_STREAM=1')
  const compiler=process.env.CC||'cc'
  if(streamable(ir)&&!options.includes('--hqtui')&&options.includes('--native')&&
     process.platform==='linux'&&process.arch==='x64'){
    const fast=flags.filter(flag=>flag!==join(root,'src/main.c')&&flag!=='-static')
    fast.push('-DTAVI_FILTER=1','-nostdlib','-static-pie','-ffreestanding','-fvisibility=hidden',join(root,'src/filter-linux.c'))
    const built=spawnSync(compiler,fast,{encoding:'utf8'})
    if(built.status===0)return exe
    console.error('Native filter entry point unavailable. Using the standard C runtime.')
  }
  const cc=spawnSync(compiler,flags,{stdio:'inherit'})
  if(cc.status!==0)throw Error(cc.error?.message||'Native build failed')
  return exe
}
function exampleInput(args){
  if(!args.length)return
  if(args.length!==2)throw Error('Use --input TEXT, --hex HEX or --input-file PATH')
  const [mode,value]=args
  if(mode==='--input')return Buffer.from(value)
  if(mode==='--input-file')return readFileSync(value)
  if(mode==='--hex'&&/^(?:[0-9a-f]{2})*$/i.test(value))return Buffer.from(value,'hex')
  throw Error('Use --input TEXT, --hex HEX (two digits per byte) or --input-file PATH')
}
async function main(){
  if(command==='setup'&&file==='js')return (await import('./js-tools.mjs')).setup()
  if(command==='sync')return (await import('./app-kit.mjs')).sync(file??'.')
  if(command==='install'&&file==='starter')return (await import('./starter.mjs')).starter(args[0],args.slice(1))
  if(command==='new')return (await import('./starter.mjs')).starter(file,args)
  if(command==='publish'&&file?.endsWith('.tavi')){
    const {project}=await import('./packages.mjs')
    return (await import('./registry.mjs')).publishModule(file,args,project().config)
  }
  if(command==='publish')return (await import('./publish.mjs')).publish(file,args)
  if(command==='share')return (await import('./share.mjs')).share(file,args)
  if(command==='pay')return (await import('./pay.mjs')).main(file,args)
  if(['login','logout','whoami'].includes(command))return (await import('./login.mjs')).session(command,file,args)
  if(command==='upgrade'){
    const auto=file==='--auto'
    if(file&&!auto)throw Error('Usage: tavi upgrade')
    const preview=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version.includes('-dev.')||process.argv[1].endsWith('/tavi-next')
    const channel=preview?'next/':''
    const manifest=spawnSync('curl',['-fsSL','--proto','=https','--proto-redir','=https','--max-time','30',
      'https://tavi.pit.world/'+channel+'SHA256SUMS?upgrade='+Date.now()],{encoding:'utf8',maxBuffer:65536})
    if(manifest.status!==0)throw Error('Unable to fetch the release manifest. Check curl and your connection.')
    const digest=manifest.stdout.match(/^([a-f0-9]{64})  tavi-cli\.tar\.gz$/m)?.[1]
    if(!digest)throw Error('Invalid release manifest. Installation left unchanged.')
    // The background check stops here when this release is already the installed one.
    if(auto&&basename(root)===digest)return
    let script=readFileSync(join(root,'scripts/install.sh'),'utf8').replace('__TAVI_SHA256__',digest)
    if(preview)script=script.replace('command_name=tavi\n','command_name=tavi-next\n').replace('channel=\n','channel=next/\n')
    const install=spawnSync('sh',[],{input:script,env:{...process.env,TAVI_CURRENT_VERSION:JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version},stdio:['pipe',auto?'ignore':'inherit',auto?'ignore':'inherit']})
    if(install.error)throw install.error
    process.exitCode=install.status??1
    if(auto&&!process.exitCode)(await import('./auto-upgrade.mjs')).prune(root,join(process.env.HOME,'.local/bin',preview?'tavi-next':'tavi'))
    return
  }
  if(command==='-m'){
    if(file==='c0mpute')return (await import('./c0mpute.mjs')).main(args)
    if(file==='hqtui'){console.log('tavi -m hqtui [FILE.tavi] [--input TEXT | --input-file PATH]\ntavi -m hqtui stats [--once | --count N] [--interval SECONDS] [--source]');return}
    if(file!=='http-server')throw Error('Available modules: c0mpute, http-server, hqtui, cli, mcp')
    return (await import('./http-server.mjs')).main(args)
  }
  if(command==='--version'||command==='-v'){
    console.log('Tavi '+JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version)
    return
  }
  if(command==='demo'){
    const {compile}=await import('./compiler.mjs')
    const source='import { square } from "math"\nprint("Answer", square(6) + 6)'
    const instance=new WebAssembly.Instance(new WebAssembly.Module(wasm(compile(source))))
    instance.exports.evaluate(0)
    console.log(source+'\n\nAnswer: '+new Float64Array(instance.exports.memory.buffer,0,1)[0])
    return
  }
  if(command==='test'){
    // Test files or folders you name, or the project you are in. Elsewhere, the checks bundled with Tavi.
    const {testCommand,hasTests}=await import('./full/commands.mjs')
    if(file!=='--bundled'&&(file||hasTests(process.cwd())))return testCommand([file,...args].filter(Boolean))
    file=undefined
  }
  if(command==='test'||command==='bench'){
    const {checkRelease}=await import('../scripts/check-release.mjs')
    const options=[file,...args].filter(Boolean)
    const pinned=command==='bench'&&options.includes('--with-runtimes')
    const modes=options.filter(arg=>arg!=='--with-runtimes')
    if(modes.length>1)throw Error('Choose one benchmark suite')
    return checkRelease(root,command,modes[0],pinned)
  }
  if(['search','info','install','add','remove','uninstall','list'].includes(command))return packages(command,process.argv.slice(3))
  if(command==='deploy'&&(!file||file.startsWith('-'))){
    if(file)args.unshift(file)
    file='main.tavi'
  }
  if(!['run','check','build','web','export','deploy'].includes(command)||!file){
    console.log('Usage: tavi run|check|build|web|export FILE.tavi [--out DIR] [--static] [--native]')
    console.log('       tavi [run] FILE.js|FILE.ts [-- ARGS...] | tavi check|build|web|deploy FILE.js|FILE.ts')
    console.log('       tavi new js|ts [DIRECTORY] | tavi setup js | tavi export DEVICE.js|DEVICE.ts')
    console.log('       tavi share FILE [--input TEXT]   (an unlisted Playground link, no account)')
    console.log('       tavi test [FILE | DIRECTORY]... [--filter TEXT] [--runs N] [--seed N]   (test() blocks and property tests)')
    console.log('       tavi check FILE.tavi [--effects] | tavi build FILE.tavi [--engine native|node]')
    console.log('       tavi build FILE.tavi [--ci | --local]   (c0mpute CI when c0mpute.toml has the tavi job)')
    console.log('       tavi login|logout coinpay|c0mpute | tavi whoami   (each service signs in with its own OAuth flow)')
    console.log('       tavi pay login|setup|status|fetch URL|URL   (x402 payments under a budget, CoinPay account)')
    console.log('       tavi publish FILE.tavi [--to GIT_URL] [--dry-run]   (a module, to a Git registry) | tavi install GIT_URL#NAME')
    console.log('       tavi publish chrome|firefox [DIRECTORY] [--dry-run]   (browser extension stores)')
    console.log('       tavi deploy [FILE.tavi] [--name NAME] [--domain DOMAIN]... [--dry-run]   (c0mpute hosting)')
    console.log('       tavi search [TERM] | info NAME | install [plugin] [NAME[@VERSION] | HTTPS_URL]... | remove NAME... | list')
    console.log('       tavi run FILE.tavi [--input TEXT | --hex HEX | --input-file PATH]')
    console.log('       tavi -m c0mpute nodes [--json | --tsv | --run FILE.tavi] | tavi new --list')
    console.log('       tavi -m http-server [PORT] [--directory DIR] [--bind IP] [--proxy /api=URL]')
    console.log('       tavi -m hqtui stats [--once | --count N] [--interval SECONDS] [--source]')
    console.log('       tavi -m hqtui [FILE.tavi] [--input TEXT] | tavi build FILE.tavi --hqtui')
    console.log('       tavi new app|form|charts|ios|android|desktop|kde|gnome|xfce|pwa|api|extension|watch|cli|mcp|c0mpute [DIRECTORY] | tavi sync [DIRECTORY]')
    console.log('       tavi mcp [FILE.tavi [--list | --call NAME --input TEXT]]')
    console.log('       tavi upgrade | demo | test | bench [all|scans|cli|charts|js|http|loop] [--with-runtimes] | --version')
    process.exitCode=command==='--help'?0:1
    return
  }
  const {ir,full}=await loadProgram(file,['check','run','build'].includes(command))
  if(full)return (await import('./full/commands.mjs')).fullCommand(command,file,full,args)
  if(command==='deploy'){
    // Build the web app, then publish it as a static site through the c0mpute plugin.
    const {deploy,deployOptions,siteName}=await import('./deploy.mjs')
    const opts=deployOptions(args),name=siteName(file,opts.name),site=join(resolve(opts.out??'out'),'web')
    web(site,ir,file)
    return deploy(site,name,opts)
  }
  if(command==='build'){
    // In a project set up for it, compile on a c0mpute builder instead of this machine.
    const {buildMode,ciBuild}=await import('./deploy.mjs')
    if(buildMode(args)==='ci'){
      console.log(ciBuild(file,args,resolve(args.includes('--out')?args[args.indexOf('--out')+1]:'out')))
      return
    }
    args=args.filter(a=>a!=='--local')
  }
  const dest=resolve(command!=='run'&&args.includes('--out')?args[args.indexOf('--out')+1]:'out')
  if(command==='check'){ if(!ir.stats)wasm(ir); console.log('OK '+file);return }
  if(command==='run'){
    const options=[],values=[],argv=[]
    if(ir.stats)argv.push(...args)
    else for(let i=0;i<args.length;i++){
      if(args[i]==='--'){
        if(!ir.cli)throw Error('Import readArgs from "cli" to accept command arguments')
        if(values.length)throw Error('Use either input flags or arguments after --')
        argv.push(...args.slice(i+1))
        break
      }
      if(['--native','--static','--hqtui','--plain'].includes(args[i]))options.push(args[i])
      else{
        if(i+1>=args.length)throw Error('Missing value for '+args[i])
        values.push(args[i],args[++i])
      }
    }
    const input=exampleInput(values)
    const tmp=mkdtempSync(join(tmpdir(),'tavi-'))
    try{
      const exe=build(tmp,ir,options)
      if(ir.stats){
        const child=spawn(exe,argv,{stdio:'inherit'})
        const interrupt=()=>child.kill('SIGINT')
        const terminate=()=>child.kill('SIGTERM')
        process.on('SIGINT',interrupt)
        process.on('SIGTERM',terminate)
        try{
          process.exitCode=await new Promise((resolve,reject)=>{
            child.once('error',reject)
            child.once('exit',code=>resolve(code??1))
          })
        }finally{
          process.off('SIGINT',interrupt)
          process.off('SIGTERM',terminate)
        }
        return
      }
      const r=spawnSync(exe,argv,input===undefined?{stdio:'inherit'}:{input,stdio:['pipe','inherit','inherit']})
      if(r.status===0&&input===undefined&&process.stdin.isTTY&&!ir.outputs.length) console.error('Input read. To display it, add print('+ir.inputName+(ir.input==='bytes'?'.length':'')+').')
      if(r.error)throw r.error
      process.exitCode=r.status??1
    }
    finally{rmSync(tmp,{recursive:true,force:true})}
    return
  }
  if(command!=='web') console.log(build(dest,ir))
  if(command==='web'||command==='export') web(join(dest,'web'),ir,file)
  if(command==='export'){
    for(const target of ['desktop','apple','android']){
      const dir=join(dest,target)
      cpSync(join(root,'templates',target),dir,{recursive:true})
      const engine=target==='android'?join(dir,'app/src/main'):dir
      if(target==='android')androidFields(engine,ir)
      for(const name of ['kernel.c','kernel.h']) cpSync(join(dest,name),join(engine,name))
    }
  }
}
try {if(command==='mcp') await (await import('./mcp.mjs')).serve(file,args); else await main()}catch(e){
  console.error((file??'tavi')+':'+e.message)
  if(/Unknown package|Unavailable package|Try tavi search/.test(e.message)){
    const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version
    console.error('Tavi '+version+' at '+join(root,'tavi')+'. Run tavi upgrade to refresh bundled packages.')
  }
  process.exitCode=1
}
