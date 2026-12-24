import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createRequire,stripTypeScriptTypes} from 'node:module'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chmodSync,copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {bundler,tool} from './js-tools.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))

export function check(file,args,device=false){
  if(args.some(a=>a!=='--syntax-only'))throw Error('Usage: tavi check FILE [--syntax-only]')
  if(/\.[cm]?ts$/.test(file)&&args.includes('--syntax-only')){
    stripTypeScriptTypes(readFileSync(file,'utf8'),{mode:'transform'})
  }else if(!/\.[cm]?ts$/.test(file)){
    const flags=process.allowedNodeEnvironmentFlags.has('--experimental-transform-types')?['--experimental-transform-types']:[]
    const result=spawnSync(process.execPath,[...flags,'--check',resolve(file)],{stdio:'inherit'})
    if(result.error)throw result.error
    if(result.status!==0){process.exitCode=1;return}
  }else{
    const ts=createRequire(import.meta.url)(join(tool('typescript'),'lib/typescript.js'))
    const options={target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.Preserve,moduleResolution:ts.ModuleResolutionKind.Bundler,
      moduleDetection:ts.ModuleDetectionKind.Force,allowImportingTsExtensions:true,skipLibCheck:true,noEmit:true,strict:true,
      paths:{'undici-types':[tool('undici-types')]},types:[]}
    const program=ts.createProgram([resolve(file),join(tool('@types/node'),'index.d.ts'),...(device?[join(root,'src/tavi.d.ts')]:[])],options)
    const errors=ts.getPreEmitDiagnostics(program)
    if(errors.length)throw Error(ts.formatDiagnostics(errors,{getCurrentDirectory:process.cwd,getCanonicalFileName:s=>s,getNewLine:()=>'\n'}).trim())
  }
  if(!device)console.log('OK '+file)
}
function bundle(file,dest,web,common=false){
  const args=[resolve(file),'--bundle','--platform='+(web?'browser':'node'),'--format='+(common?'cjs':'esm'),
    '--target='+(web?'es2022':'node22'),'--outfile='+dest,'--log-level=warning','--legal-comments=inline']
  if(!web&&!common)args.push('--banner:js=import {createRequire as __taviRequire} from "node:module";import {dirname as __taviDir} from "node:path";var __filename=process.execPath,__dirname=__taviDir(__filename),require=__taviRequire(__filename);')
  execFileSync(bundler(),args,{stdio:'inherit'})
}

// The bundled ESM entry lives inside the executable. A synchronous loader
// makes top-level await and Node built-ins work without unpacking at runtime.
function boot(common){
  if(common){
    // CommonJS entry guards compare their module object with require.main.
    // esbuild's ESM wrapper would hide that identity.
    const Module=require('node:module')
    const entry=new Module(process.execPath)
    entry.id='.'
    entry.filename=process.execPath
    entry.paths=Module._nodeModulePaths(require('node:path').dirname(entry.filename))
    process.mainModule=entry
    entry._compile(require('node:sea').getAsset('app.mjs','utf8'),entry.filename)
    entry.loaded=true
    return
  }
  const {registerHooks}=require('node:module')
  const url=require('node:url').pathToFileURL(process.execPath+'.mjs').href
  const source=require('node:sea').getAsset('app.mjs','utf8')
  registerHooks({
    resolve(id,context,next){return id===url?{url,shortCircuit:true}:next(id,context)},
    load(id,context,next){return id===url?{source,format:'module',shortCircuit:true}:next(id,context)}
  })
  import(url).catch(error=>{console.error(error);process.exitCode=1})
}
function executable(file,out){
  if(!['linux','darwin','win32'].includes(process.platform))throw Error('Standalone packaging supports Linux, macOS and Windows.')
  const name=process.platform==='win32'?'app.exe':'app'
  const tmp=mkdtempSync(join(out,'.tavi-build-'))
  try{
    const exe=join(tmp,name),source=join(tmp,'app.mjs'),blob=join(tmp,'app.blob')
    let common=/\.c[jt]s$/.test(file)
    if(/\.[jt]s$/.test(file)){
      const text=readFileSync(file,'utf8')
      if(/\brequire\s*\.\s*main\b/.test(text)){
        const {parse}=createRequire(import.meta.url)('./vendor/acorn/acorn.mjs')
        try{
          parse(file.endsWith('.ts')?stripTypeScriptTypes(text,{mode:'transform'}):text,{ecmaVersion:'latest',sourceType:'script',allowHashBang:true})
          common=true
        }catch{} // ESM syntax requires the module loader.
      }
    }
    bundle(file,source,false,common)
    const api=join(tool('postject'),'dist/api.js')
    const main=join(tmp,'boot.cjs')
    writeFileSync(main,'('+boot.toString()+')('+common+')')
    const config=join(tmp,'sea.json')
    writeFileSync(config,JSON.stringify({main,output:blob,assets:{'app.mjs':source},disableExperimentalSEAWarning:true,execArgvExtension:'none'}))
    execFileSync(process.execPath,['--experimental-sea-config',config],{stdio:'pipe'})
    copyFileSync(process.execPath,exe)
    chmodSync(exe,0o755)
    if(process.platform==='darwin')execFileSync('codesign',['--remove-signature',exe])
    const inject='require(process.argv[1]).inject(process.argv[2],"NODE_SEA_BLOB",require("node:fs").readFileSync(process.argv[3]),{sentinelFuse:"NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",machoSegmentName:"NODE_SEA"}).catch(e=>{console.error(e);process.exitCode=1})'
    execFileSync(process.execPath,['--input-type=commonjs','-e',inject,api,exe,blob],{stdio:'pipe',maxBuffer:8*1024*1024})
    if(process.platform==='darwin')execFileSync('codesign',['--sign','-',exe])
    renameSync(exe,join(out,name))
    console.log(join(out,name))
  }finally{rmSync(tmp,{force:true,recursive:true})}
}
// A program that is already one bundled module, from the full-language builder.
export function packageNode(code,out){
  const tmp=mkdtempSync(join(out,'.tavi-node-'))
  try{writeFileSync(join(tmp,'program.mjs'),code);executable(join(tmp,'program.mjs'),out)}
  finally{rmSync(tmp,{recursive:true,force:true})}
}
function browser(file,out){
  const dir=join(out,'web')
  if(existsSync(dir)&&lstatSync(dir).isSymbolicLink())throw Error('Refusing linked web output')
  const tmp=mkdtempSync(join(out,'.tavi-web-'))
  try{
    bundle(file,join(tmp,'app.mjs'),true)
    const template=join(root,'templates/web')
    const icons=[192,512].map(n=>({src:'icon'+n+'.png',sizes:n+'x'+n,type:'image/png'}))
    for(const icon of icons)copyFileSync(join(template,icon.src),join(tmp,icon.src))
    writeFileSync(join(tmp,'app.webmanifest'),JSON.stringify({name:'Tavi app',start_url:'./',scope:'./',display:'standalone',icons}))
    writeFileSync(join(tmp,'index.html'),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="manifest" href="./app.webmanifest"><title>Tavi app</title></head><body><main id="app"></main><script type="module" src="./app.mjs"></script><script type="module" src="./offline.js"></script></body></html>')
    writeFileSync(join(tmp,'offline.js'),"if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')\n")
    const files=['app.mjs','offline.js','index.html','app.webmanifest',...icons.map(i=>i.src)]
    const hash=createHash('sha256')
    for(const name of files)hash.update(readFileSync(join(tmp,name)))
    const sw=readFileSync(join(template,'sw.js'),'utf8').replace("'./view.js','./app.json','./app.wasm'","'./app.mjs','./offline.js'")
    writeFileSync(join(tmp,'sw.js'),sw.replace('__VERSION__',hash.update(sw).digest('hex')))
    mkdirSync(dir,{recursive:true})
    for(const name of [...files,'sw.js'])renameSync(join(tmp,name),join(dir,name))
    return dir
  }finally{rmSync(tmp,{force:true,recursive:true})}
}
export async function scriptCommand(cmd,file,args){
  if(cmd==='check')return check(file,args)
  if(cmd==='export')throw Error('Device export requires a static import from "tavi:ui" or another tavi: package. Start with tavi new ts or tavi new js.')
  if(cmd==='deploy'){
    const {deploy,deployOptions,siteName}=await import('./deploy.mjs')
    const opts=deployOptions(args),name=siteName(file,opts.name),out=resolve(opts.out||'out')
    mkdirSync(out,{recursive:true})
    return deploy(browser(file,out),name,opts)
  }
  let out=resolve('out')
  for(let i=0;i<args.length;i++){
    if(args[i]==='--out'&&args[i+1]&&!args[i+1].startsWith('-'))out=resolve(args[++i])
    else if(cmd!=='build'||args[i]!=='--local')throw Error('Use --out DIR. Native compiler flags and CI are for device entries.')
  }
  mkdirSync(out,{recursive:true})
  if(cmd==='web')return console.log(browser(file,out))
  return executable(file,out)
}
