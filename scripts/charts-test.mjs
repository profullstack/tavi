import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {compile} from '../src/compiler.mjs'
import {modules} from '../src/modules.mjs'
import {wasm} from '../src/wasm.mjs'
const dir=mkdtempSync(join(tmpdir(),'tavi-chart-'))
const run=(bin,...args)=>execFileSync(bin,args,{cwd:dir,stdio:'pipe',encoding:'utf8'})
const tavi=(...args)=>run(resolve('tavi'),...args)
const read=f=>readFileSync(join(dir,f),'utf8')
const charts=modules.find(m=>m.name==='charts')
const src='import {chart} from "charts"\n'
for(const [bad,msg] of [['chart("line","", [1])',/title/],['chart("bar","x",[])',/point/],
 ['chart("pie","X",[-1])',/negative/],['chart("bar","x",{a:1,a:2})',/distinct/],
 ['chart("bad","x",[2])',/Unknown chart/],['chart("line","x",['+'1,'.repeat(4097)+'])',/4096/],
 ['const t=await readText() chart("line","x",[t])',/Expected number/]])assert.throws(()=>compile(src+bad),msg)
assert.equal(compile(charts.example).ui.charts.length,3)
const live=compile(charts.live)
const app=new WebAssembly.Instance(new WebAssembly.Module(wasm(live))).exports
const bytes=Buffer.from('café 🌍')
new Uint8Array(app.memory.buffer,1024).set(bytes)
app.evaluate(bytes.length)
assert.deepEqual([...new Float64Array(app.memory.buffer,0,3)],[2,6,10])
try{
  tavi('install','@profullstack/charts')
  assert.match(tavi('list'),/charts@0\.3\.0/)
  tavi('new','charts','store')
  const shared='store/packages/shared/main.tavi'
  assert.equal(read(shared),charts.example)
  run('sh','store/apps/cli/build.sh')
  assert.match(run('./store/apps/cli/draft'),/Mon 9[\s\S]*Desktop 24/)
  assert.match(read('store/apps/pwa/sw.js'),/charts.js/)
  assert.match(read('store/apps/desktop/app.c'),/cairo_arc/)
  assert.match(read('store/apps/ios/App.swift'),/NativePlot/)
  assert.match(read('store/apps/android/app/src/main/bridge.c'),/tavi_chart_layout/)
  writeFileSync(join(dir,shared),charts.live)
  tavi('sync','store')
  assert.match(tavi('run',shared,'--','--sample'),/Words 2  Characters 6  Bytes 10/)
  const all=src+['line','area','bar','scatter','pie','donut','sparkline'].map(kind=>
    'chart("'+kind+'","'+kind+'",'+(['pie','donut'].includes(kind)?'[2,3,5]':'[-2,0,2]')+')').join('\n')
  writeFileSync(join(dir,'all.tavi'),all)
  tavi('build','all.tavi')
  writeFileSync(join(dir,'layout.c'),'#include "kernel.h"\n#include <assert.h>\nint main(){double b[7];assert(tavi_charts()==7);for(int i=0;i<7;i++){assert(tavi_chart_type(i)==i);tavi_chart_layout(i,0,b);assert(b[5]==1&&b[4]==.5);if(i==4||i==5)assert(b[3]==.2&&b[6]==0);else assert(b[3]==0&&b[6]==.5);}return 0;}')
  run('cc','-std=c11','-O3','-Iout','layout.c','out/kernel.c','-o','layout')
  run('./layout')
  writeFileSync(join(dir,'plain.tavi'),'print(42)')
  tavi('web','plain.tavi','--out','plain')
  assert.ok(!existsSync(join(dir,'plain/web/charts.js')))
}finally{rmSync(dir,{recursive:true,force:true})}
console.log('PASS • charts, native layout, CLI, reactive Wasm, offline bundle and diagnostics')
