import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,existsSync,readFileSync,writeFileSync,rmSync,renameSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {dispatch} from '../src/mcp.mjs'
const dir=mkdtempSync(join(tmpdir(),'tavi-scripts-')),bin=resolve('tavi')
const save=(f,data)=>writeFileSync(join(dir,f),data)
const read=f=>readFileSync(join(dir,f),'utf8')
const opts={cwd:dir,encoding:'utf8',stdio:'pipe',timeout:90000}
const tavi=(...args)=>execFileSync(bin,args,opts)
const fails=(...args)=>{const r=spawnSync(bin,args,opts);assert.ok(r.status>0,args.join(' '));return r.stderr}
try{
  save('a.mjs',"console.log(await Promise.resolve('hi'),process.argv[2],import.meta.main)")
  assert.equal(tavi('a.mjs','test'),'hi test true\n')
  save('common.cjs','console.log(require.main===module,require("node:path").basename("/x/y"))')
  assert.equal(tavi('run','common.cjs'),'true y\n')
  save('plain.js','// from "tavi:ui"\nconsole.log("tavi:ui",process.argv[2])')
  assert.equal(tavi('run','plain.js','--','--foo'),'tavi:ui --foo\n')
  save('read.js','console.log(require("node:fs").readFileSync(0,"utf8"))')
  assert.equal(execFileSync(bin,['read.js'],{...opts,input:'pipe'}),'pipe\n')
  save('bad.js','const =')
  fails('check','bad.js')
  save('exit.js','process.exit(23)')
  assert.equal(spawnSync(bin,['exit.js'],opts).status,23)
  save('square.ts','export const square = (n:number):number => n*n')
  save('main.ts',`import {square} from './square.ts'
enum Dice { sides=6 }
const value:number = await Promise.resolve(square(Dice.sides))
console.log(value,process.argv[2])`)
  assert.equal(tavi('main.ts','hello'),'36 hello\n')
  assert.match(tavi('check','main.ts','--syntax-only'),/OK/)
  save('bad.ts','const x: = 2')
  fails('check','bad.ts','--syntax-only')
  assert.match(fails('export','main.ts'),/Device export/)
  const rpc=(source,language)=>dispatch('tools/call',{name:'tavi_run',arguments:{language,source,input:'Hello Tavi'}})
  for(const lang of ['js','ts']){
    tavi('new',lang,lang)
    const file=lang+'/packages/shared/main.'+lang
    const source=read(file)
    assert.match(tavi('run',file,'--','Hello','Tavi'),/Words: 2\nCharacters: 10/)
    assert.match((await rpc(source,lang)).content[0].text,/Words: 2/)
    assert.ok((await rpc("process.exit(17)",lang)).isError)
    // In the hosted sandbox there is no process to end, so this is an error and nothing exits.
    const escape=await rpc(source+"\nprocess.exit(17)",lang)
    assert.ok(escape.isError)
    assert.match(escape.content[0].text,/process/)
    const original=read(lang+'/apps/cli/kernel.c')
    save(file,source.replace('Field notes','New title'))
    tavi('sync',lang)
    assert.equal(JSON.parse(read(lang+'/apps/pwa/app.json')).title,'New title')
    assert.ok(WebAssembly.validate(readFileSync(join(dir,lang+'/apps/pwa/app.wasm'))))
    for(const path of ['ios','desktop','android/app/src/main','cli'])assert.notEqual(read(lang+'/apps/'+path+'/kernel.c'),original)
    tavi('export',file,'--out',lang+'/build')
    assert.equal(execFileSync(join(dir,lang+'/build/app'),['Hello','Tavi'],opts),tavi(file,'--','Hello','Tavi'))
    assert.match(tavi('deploy',file,'--dry-run'),/hosting publish/)
    save('mix.'+lang,source+'\nimport fs from "node:fs"')
    assert.match(fails('build','mix.'+lang),/only import tavi:/)
  }
  console.log('PASS • JS, CommonJS, async TypeScript, scripts, device starters, MCP isolation, sync and export')
  // Extra integration tests require the verified tool cache and room for a Node executable.
  if(process.env.TAVI_TEST_JS_BUILD==='1'){
    assert.match(tavi('check','main.ts'),/OK/)
    save('wrong.ts','const n: number = "abc"')
    assert.match(fails('check','wrong.ts'),/TS2322/)
    save('page.ts','import {square} from "./square.ts";document.querySelector("#app")!.textContent=String(square(7))')
    tavi('web','page.ts')
    assert.ok(read('out/web/app.mjs').includes('square'))
    assert.ok(!read('out/web/sw.js').includes('app.wasm'))
    assert.match(tavi('deploy','page.ts','--dry-run'),/hosting publish/)
    tavi('build','main.ts')
    renameSync(join(dir,'out/app'),join(dir,'standalone'))
    for(const f of ['main.ts','square.ts'])rmSync(join(dir,f))
    assert.equal(execFileSync(join(dir,'standalone'),['test'],{...opts,env:{...process.env,PATH:''}}),'36 test\n')
    tavi('build','common.cjs')
    assert.equal(execFileSync(join(dir,'out/app'),[],{...opts,env:{...process.env,PATH:''}}),'true y\n')
    console.log('PASS • strict TypeScript checks, browser bundle, offline cache and self-contained executable')
  }
}finally{rmSync(dir,{recursive:true,force:true})}
