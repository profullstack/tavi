import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {compile} from './src/compiler.mjs'
import {wasm} from './src/wasm.mjs'
function build(name) {
  const file='examples/'+name+'.tavi'
  execFileSync('./tavi',['build',file,'--out','out/test'])
  const ir=compile(readFileSync(file,'utf8'))
  const x=new WebAssembly.Instance(new WebAssembly.Module(wasm(ir))).exports
  return (input,expected)=>{
    const bytes=Buffer.from(input)
    if(bytes.length+1024>x.memory.buffer.byteLength)x.memory.grow(Math.ceil(bytes.length/65536))
    new Uint8Array(x.memory.buffer,1024).set(bytes)
    x.evaluate(bytes.length)
    assert.deepEqual(Array.from(new Float64Array(x.memory.buffer,0,expected.length)),expected)
    assert.deepEqual(execFileSync('./out/test/app',[],{input:bytes,encoding:'utf8'}).trim().split('\n').map(s=>Number(s.split(': ').at(-1))),expected)
  }
}
const stats=build('text-stats')
stats('one two\n😀',[3,9,1,12])
stats('',[0,0,0,0])
stats('a\t\r\nb 山',[3,7,1,9])
const count=build('count')
for(const n of [0,1,63,64,65,16319,16320,16321,32640,65537,1000000]){
  count(Buffer.alloc(n,10),[n])
  const data=Buffer.from(Array.from({length:n},(_,i)=>(i*13)&255))
  count(data,[data.filter(x=>x===10).length])
}
build('price')('',[6000])
for(const bad of ['const a = await readText() print(a.count(10))','print(x)','const a: string = 3 print(a)','const a = await readBytes() print(a.count(256))','print(2+)','function f(x){return f(x)} print(f(1))'])assert.throws(()=>compile(bad))
console.log('PASS • native, WebAssembly, boundary inputs, UTF-8, compiler diagnostics')
const messages=['initialize','tools/list','tools/call'].map((method,id)=>JSON.stringify({
  jsonrpc:'2.0',method,id,params:{name:'tavi_run',arguments:{source:'const s = await readText() print(s.length)',input:'a😀'}}
}))
const replies=execFileSync('./tavi',['mcp'],{encoding:'utf8',input:messages.join('\n')+'\n'}).trim().split('\n').map(s=>JSON.parse(s))
assert.equal(replies[2].result.content[0].text,'2')
console.log('PASS • stdio MCP')

import {modules} from './src/modules.mjs'
import {mkdirSync,writeFileSync,rmSync,mkdtempSync} from 'node:fs'
import {resolve} from 'node:path'
execFileSync(process.execPath,['scripts/modules.mjs','--check'])
for(const m of modules){
  if(m.name==="charts"||m.name==="css-tavi"||m.name==="footer-tavi"||m.name==="cross-promo-tavi") continue // Visual output is checked separately below.
  const ir=compile(m.example)
  const app=new WebAssembly.Instance(new WebAssembly.Module(wasm(ir))).exports
  const data=Buffer.from(m.input)
  new Uint8Array(app.memory.buffer,1024).set(data)
  app.evaluate(data.length)
  const web=[...new Float64Array(app.memory.buffer,0,m.expected.length)]
  const cli=execFileSync('./tavi',['run','modules/'+m.name+'/example.tavi','--plain'],{input:data,encoding:'utf8'})
  const native=cli.trim().split('\n').map(l=>Number(l.split(': ').at(-1)))
  for(const results of [web,native]){
    assert.equal(results.length,m.expected.length)
    results.forEach((v,i)=>assert.ok(Math.abs(v-m.expected[i])<1e-10,m.name+' '+v))
  }
}
for(const bad of ['import { square } from "../math" print(square(2))','import { fake } from "math" print(fake(1))','import { words } from "text" print(words(5))','import { square } from "math" function square(x){ return x } print(1)'])assert.throws(()=>compile(bad))
const dir=mkdtempSync('out/deps-')
try{
  const cli=(...args)=>execFileSync(resolve('tavi'),args,{cwd:dir,encoding:'utf8',stdio:'pipe'})
  mkdirSync(dir+'/src')
  writeFileSync(dir+'/src/main.tavi','import {square} from "math" import {percentOf} from "percent" print(percentOf(square(5),40))')
  assert.match(cli('search','square'),/math@/)
  assert.match(cli('info','time'),/minutes/)
  cli('install','plugin','@profullstack/x402-gateway')
  assert.match(cli('list'),/x402-gateway@0.22.0/)
  writeFileSync(dir+'/src/week.tavi','import {passCents} from "@profullstack/x402-gateway" print(passCents(100,7))')
  assert.equal(cli('run','src/week.tavi').trim(),'700')
  cli('add','math@0.1.0','percent')
  assert.equal(cli('run','src/main.tavi').trim(),'10')
  assert.throws(()=>cli('add','units','math@9.9.9'))
  assert.doesNotMatch(cli('list'),/units/)
  cli('remove','math')
  assert.doesNotMatch(cli('list'),/math/)
  writeFileSync(dir+'/tavi.json','{"dependencies":{"percent":"9.9.9"}}')
  assert.throws(()=>cli('check','src/main.tavi'),/pinned to/)
}finally{rmSync(dir,{recursive:true,force:true})}
console.log('PASS • '+modules.length+' packages, offline pins, search, diagnostics, native and WebAssembly examples')

const urlDir=mkdtempSync('out/url-')
try{
  const bin=resolve('tavi')
  const preload=resolve(urlDir,'fixture.mjs')
  writeFileSync(preload,`globalThis.fetch=async url=>{
    if(url.hostname!=='packages.example.org')throw Error('Unexpected host')
    return new Response(url.pathname==='/broken.tavi'?'print(42)':url.pathname==='/big.tavi'?' '.repeat(65537):'function twice(x: number): number { return x * 2 }')
  }`)
  const cli=(...args)=>execFileSync(process.execPath,['--import',preload,bin,...args],{cwd:urlDir,encoding:'utf8',stdio:'pipe'})
  cli('install','plugin','math')
  cli('install','https://packages.example.org/demo.tavi')
  const config=JSON.parse(readFileSync(urlDir+'/tavi.json','utf8'))
  assert.equal(config.dependencies.math,'0.1.0')
  const path=urlDir+'/.tavi/modules/'+config.dependencies.demo.sha256+'.tavi'
  writeFileSync(urlDir+'/app.tavi','import {twice} from "demo" import {square} from "math" print(twice(square(3)))')
  assert.equal(execFileSync(bin,['run','app.tavi'],{cwd:urlDir,encoding:'utf8'}).trim(),'18')
  rmSync(path)
  assert.throws(()=>cli('check','app.tavi'),/restore/)
  cli('install')
  assert.equal(cli('run','app.tavi').trim(),'18')
  for(const spec of ['http://packages.example.org/demo.tavi','https://packages.example.org/broken.tavi','https://packages.example.org/big.tavi','https://packages.example.org/text.tavi','https://packages.example.org/install.js'])assert.throws(()=>cli('install',spec))
  writeFileSync(path,'function twice(x){return x * 4}')
  assert.throws(()=>cli('run','app.tavi'),/SHA-256/)
  cli('uninstall','demo')
  assert.throws(()=>cli('check','app.tavi'),/Unknown package/)
}finally{rmSync(urlDir,{recursive:true,force:true})}
console.log('PASS • HTTPS install fixture, offline build, restore, invalid modules, integrity check, uninstall')
for(const byte of [0,63,64,65,90,123,125,127,128,255]){
  const ir=compile('const d = await readBytes() print(d.count('+byte+'))')
  const test=new WebAssembly.Instance(new WebAssembly.Module(wasm(ir))).exports
  new Uint8Array(test.memory.buffer,1024,256).set(Array.from({length:256},(_,i)=>i))
  test.evaluate(256)
  assert.equal(new Float64Array(test.memory.buffer,0,1)[0],1)
}

const runCount=(...args)=>execFileSync('./tavi',['run','examples/count.tavi',...args],{encoding:'utf8',stdio:'pipe'}).trim()
assert.equal(runCount('--input','hello'),'Line breaks: 0')
assert.equal(runCount('--hex','4100420a'),'Line breaks: 1')
writeFileSync('out/test/binary.in',Buffer.from([0,10,255,10]))
assert.equal(runCount('--input-file','out/test/binary.in'),'Line breaks: 2')
assert.throws(()=>runCount('--hex','FFF'),/two digits/)
const read='const text = await readText()'
const echo='const text = await readText("Name: ")\nprint(text)\nprint("Words",text.words())'
assert.equal(compile(read).outputs.length,0)
assert.equal(compile(echo).prompt,'Name: ')
assert.equal(compile(echo).outputs[0].ref.type,'string')
assert.throws(()=>compile('const d = await readBytes() print(d)'),/bytes/)
writeFileSync('out/test/read.tavi',read)
writeFileSync('out/test/echo.tavi',echo)
assert.equal(execFileSync('./tavi',['run','out/test/read.tavi','--input','hello'],{encoding:'utf8'}),'')
assert.equal(execFileSync('./tavi',['run','out/test/echo.tavi'],{input:'hi\n🌎',encoding:'utf8'}),'hi\n🌎\nWords: 2\n')
const {dispatch}=await import('./src/mcp.mjs')
assert.equal(dispatch('tools/call',{name:'tavi_run',arguments:{source:echo,input:'José'}}).content[0].text,'José\nWords: 1')
const dash=execFileSync('./tavi',['-m','hqtui','--input','Tavi makes terminals bright'],{encoding:'utf8'})
for(const key of ['HQTUI','Character budget','67.5%','50%','█'])assert.ok(dash.includes(key),key)
assert.ok(!dash.includes('\x1b'))
console.log('PASS • readText, text printing, native HQTUI and MCP')
await import('./scripts/http-test.mjs')
await import('./scripts/snippets-test.mjs')
await import('./scripts/starters-test.mjs')
await import('./scripts/app-kit-test.mjs')
await import('./scripts/stats-test.mjs')
await import('./scripts/bench-runtimes-test.mjs')
await import('./scripts/reductions-test.mjs')
await import('./scripts/forms-test.mjs')
await import('./scripts/webview-test.mjs')
await import('./scripts/css-test.mjs')
await import('./scripts/auto-upgrade-test.mjs')
await import('./scripts/footer-test.mjs')
await import('./scripts/promo-test.mjs')
await import('./scripts/features-test.mjs')
await import('./scripts/charts-test.mjs')
await import('./scripts/stl-test.mjs')
await import('./scripts/deploy-test.mjs')
await import('./scripts/extension-test.mjs')
await import('./scripts/watch-test.mjs')
await import('./scripts/publish-test.mjs')
await import('./scripts/registry-test.mjs')
await import('./scripts/pay-test.mjs')
await import('./scripts/javascript-test.mjs')
await import('./scripts/full-test.mjs')
await import('./scripts/showcase-test.mjs')
await import('./scripts/sandbox-test.mjs')
await import('./scripts/derive-test.mjs')
