// The full language: programs past the kernel, on Node, in a native executable, in a page and in the servers.
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {compile} from '../src/compiler.mjs'
import {beyondKernel,checkText,emit,loadFull,packageExports,packageModule,refinements,runtimePath} from '../src/full.mjs'
import {modules} from '../src/modules.mjs'
import {number} from '../src/full/runtime.js'
const dir=mkdtempSync(join(tmpdir(),'tavi-full-')),bin=resolve('tavi')
const save=(name,text)=>{writeFileSync(join(dir,name),text);return join(dir,name)}
const run=(args,input='')=>spawnSync(bin,args,{cwd:dir,input,encoding:'utf8',timeout:120000})
const ok=(args,input)=>{const r=run(args,input);assert.equal(r.status,0,args.join(' ')+'\n'+r.stderr+r.stdout);return r.stdout}
const fails=(args,pattern,input)=>{const r=run(args,input);assert.notEqual(r.status,0,args.join(' '));assert.match(r.stderr+r.stdout,pattern)}
const cache=resolve(process.env.TAVI_CACHE_DIR||join(process.env.XDG_CACHE_HOME||join(homedir(),'.cache'),'tavi'),'js-v1')
const cached=name=>existsSync(cache)&&readdirSync(cache,{recursive:false}).some(f=>f.startsWith(name))
try{
  // Which programs stay in the kernel, which go on, and which are simply wrong.
  const fate=source=>{try{compile(source);return 'kernel'}catch(e){return beyondKernel(e)?'full':'error'}}
  assert.equal(fate('const t = await readText()\nprint("Words", t.words())'),'kernel')
  for(const s of ['let a = 1','for (const x of [1]) print(x)','print(`a`)','class A {}','import { test } from "test"','print(Math.max(1, 2))','function f(n: number): number { return f(n) }\nprint(f(1))'])assert.equal(fate(s),'full',s)
  for(const s of ['const a: string = 3\nprint(a)','print(x)','const t = await readBytes()\nprint(t.words())'])assert.equal(fate(s),'error',s)
  // Every export of every bundled package exists in the full language too.
  for(const m of modules){
    const names=await import(pathToFileURL(save(m.name+'.mjs',packageModule(m.name,runtimePath))).href)
    assert.deepEqual(packageExports(m.name).filter(n=>!(n in names)&&n!=='var'),[],m.name)
  }
  for(const [v,text] of [[0.1+0.2,'0.3'],[1e21,'1e+21'],[1e-7,'1e-07'],[-0,'-0'],[123456789012345,'123456789012345'],[1e15,'1e+15'],[2.5,'2.5'],[1/3,'0.333333333333333'],[Infinity,'inf']])assert.equal(number(v),text)
  // Refinement syntax is rewritten in code and nowhere else.
  assert.equal(refinements('const s = `\ntype A = number where self > 1\n`\n/* \ntype B = number where self > 1\n*/').rules.length,0)
  assert.deepEqual(refinements('type A = number where self > 1\nexport type B = A where self < 9 // small').rules.map(r=>[r.name,r.base,r.rule]),[['A','number','self > 1'],['B','A','self < 9']])

  save('shapes.tavi','export type Shape = { kind: "square"; side: number } | { kind: "circle"; r: number }\nexport type Side = number where self > 0\nexport const area = (s: Shape): number => s.kind === "square" ? s.side ** 2 : Math.PI * s.r ** 2\n')
  save('scale.ts','export enum Unit { M = 1, Cm = 100 }\nexport const to = (v: number, u: Unit): number => v * u\n')
  const main=save('main.tavi',`import { area, Shape, Side } from "./shapes.tavi"
import { Unit, to } from "./scale"
import { sortBy, sumBy } from "stl"
import { square } from "math"
import { files } from "effects"
type Even = number where self % 2 === 0
class Stack<T> { #items: T[] = []; push(x: T) { this.#items.push(x); return this } get size() { return this.#items.length } }
function* count(n: number) { for (let i = 0; i < n; i++) yield i }
const text = await readText()
const shapes: Shape[] = text.trim().split("\\n").map((l, i) => i % 2 ? { kind: "circle", r: Number(l) } : { kind: "square", side: Number(l) })
print("Total", sumBy(shapes, area))
print("Many", [...count(5000)].reduce((a, b) => a + b, 0))
print("Sorted", sortBy([10, 9, 1]))
print("Unit", to(square(2), Unit.Cm))
print("Stack", new Stack<number>().push(1).push(2).size)
const path = "note-" + Date.now() + ".txt"
files.write(path, "héllo 山")
print("File", files.read(path), files.readBytes(path).length)
files.remove(path)
for (const v of [3, 4]) try { print("Even", Even.check(v)) } catch (e) { print((e as Error).message) }
print("Side", Side.is(-1))
await new Promise(r => setTimeout(r, 1))
print("Done")
`)
  const expected='Total: 16.5663706143592\nMany: 12497500\nSorted[0]: 1\nSorted[1]: 9\nSorted[2]: 10\nUnit: 400\nStack: 2\nFile: héllo 山 10\n3 is not a valid Even (self % 2 === 0)\nEven: 4\nSide: 0\nDone\n'
  assert.equal(ok(['run','main.tavi'],'2\n2\n'),expected)
  assert.equal(ok(['run','main.tavi','--input','2\n2']),expected)

  // Mistakes are reported before anything runs, at the line the author wrote.
  save('typo.tavi','let a = 1\n\nprint(aa)\n')
  fails(['run','typo.tavi'],/typo\.tavi:3:7  Unknown name aa/)
  save('syntax.tavi','let a = 1\nlet b: = 2\n')
  fails(['run','syntax.tavi'],/syntax\.tavi:2:8/)
  save('lost.tavi','import { x } from "./nowhere.tavi"\nlet y = x\n')
  fails(['run','lost.tavi'],/1:19  Cannot find \.\/nowhere\.tavi/)
  save('uses-bad.tavi','import { y } from "./syntax.tavi"\nlet z = y\n')
  fails(['run','uses-bad.tavi'],/syntax\.tavi:2:8/)
  save('boom.tavi','let n = 0\nfunction go() {\n  throw new Error("boom " + n)\n}\ngo()\n')
  fails(['run','boom.tavi'],/boom 0[\s\S]*boom\.tavi:3:9/)
  assert.throws(()=>checkText('import a from "../../etc/passwd"\nlet b = a'),/Only Tavi packages/)
  assert.throws(()=>checkText('let a = b'),/Unknown name b/)
  save('look.tavi','import { main } from "ui"\nimport { look } from "css-tavi"\nlet name = "bento"\nlook(name)\nmain()\n')
  fails(['run','look.tavi'],/4:6  Use literal values in look/)
  save('look.tavi','import { main } from "ui"\nimport { look } from "css-tavi"\nlet name = "bento"\nlook("nope")\nmain(name)\n')
  fails(['run','look.tavi'],/4:1  Unknown look nope/)

  // Pages are values: loops, functions and escaping.
  save('page.tavi','import { main, ul, li, p } from "ui"\nconst names = ["a<b", "c"]\nconst row = (n: string) => li({class: "row"}, n)\nmain(ul(names.map(row)))\nfor (const n of names) p({hidden: true, title: "\\"q\\""}, n)\n')
  const page=ok(['run','page.tavi'])
  assert.ok(!page.includes("setAttribute('data-tavi-result'"),'a full-language page has no form preview helper')
  assert.ok(page.includes('<ul><li class="row">a&lt;b</li><li class="row">c</li></ul></main><p hidden title="&quot;q&quot;">a&lt;b</p>'),page)
  save('document.tavi','import { html, head, title, body, h1 } from "ui"\nlet name = "Notes"\nhtml({lang: "en"}, head(title(name)), body(h1(name)))\n')
  assert.equal(ok(['run','document.tavi']).trim(),'<!doctype html><html lang="en"><head><title>Notes</title></head><body><h1>Notes</h1></body></html>')

  // Tests, shrinking, effects, tasks and the model checker.
  save('good.tavi',`import { test, equal, throws } from "test"
import { files, clock, provide, memoryFiles, faultyFiles, fixedClock } from "effects"
import { all, race, raceOk, scope, sleep, timeout } from "tasks"
import { explore, prove } from "verify"
const door = (safe: boolean) => ({ init: { a: false, b: false }, actions: ["a", "b"] as const, rules: { apart: (s: any) => !(s.a && s.b) },
  next: (s: any, k: "a" | "b") => { if (safe && !s[k] && s[k === "a" ? "b" : "a"]) return null; s[k] = !s[k] } })
test("model", () => { equal(prove(door(true)).states, 3); equal(explore(door(false)).path.map(p => p.action), [null, "a", "b"]); throws(() => prove(door(false)), "Broken rule: apart") })
test("sorting", t => { const xs = t.list(() => t.int()); equal([...xs].sort((a, b) => a - b).length, xs.length) })
const save = (path: string, body: string) => { files.write(path, body); return clock.now() }
test("faults", () => provide({ files: faultyFiles({ failWrite: 2 }), clock: fixedClock(7) }, () => {
  equal(save("n", "one"), 7); throws(() => save("n", "two"), /I\\/O/); equal(files.read("n"), "one") }))
test("isolation", async () => {
  const seen = await Promise.all([1, 2].map(n => provide({ clock: fixedClock(n) }, async () => { await Promise.resolve(); await sleep(10); return clock.now() })))
  equal(seen, [11, 12])
})
test("cancel", async () => {
  const log: string[] = []
  await throws(() => all([async s => { try { await sleep(60000, s) } finally { log.push("clean") } }, async () => { throw Error("down") }]), "down")
  equal(log, ["clean"])
  equal(await raceOk([async () => { throw Error("x") }, async () => 5]), 5)
  await throws(() => race([async () => { throw Error("x") }, async s => { await sleep(60000, s) }]), "x")
  await throws(() => timeout(2, s => sleep(60000, s)), /Timed out/)
  await throws(() => scope(async ({ fork }) => { fork(async s => { await sleep(60000, s) }); fork(async () => { throw Error("child") }) }), "child")
})
test("bounded", async () => {
  let now = 0, most = 0
  await scope({ max: 2 }, async ({ fork }) => { for (let i = 0; i < 6; i++) fork(async () => { most = Math.max(most, ++now); await sleep(1); now-- }) })
  equal([now, most], [0, 2])
})
`)
  const began=Date.now()
  assert.match(ok(['test','good.tavi']),/PASS • 6 passed/)
  assert.ok(Date.now()-began<20000,'cancelled sleeps end the program')
  save('small.tavi','import { test, assert } from "test"\ntest("sum", t => { assert(t.list(() => t.int()).reduce((a, b) => a + b, 0) < 500) })\ntest("text", t => { assert(!t.string().includes("Z")) })\n')
  const report=run(['test','small.tavi','--seed','42'])
  assert.equal(report.status,1)
  assert.match(report.stdout,/smallest failing input: \[500\]\n[^\n]*--seed 42/)
  assert.match(report.stdout,/smallest failing input: "Z"/)
  assert.match(ok(['test','good.tavi','--filter','model']),/1 passed/)
  save('empty.tavi','let a = 1\n')
  assert.match(ok(['search','model checker']),/verify/)
  assert.match(ok(['info','tasks']),/raceOk/)

  // A program behind the MCP server runs once per call.
  save('tools.tavi','import { tool } from "mcp"\nconst text = await readText()\nlet longest = ""\nfor (const w of text.split(" ")) if (w.length > longest.length) longest = w\ntool("longest", "The longest word.", longest)\n')
  assert.equal(ok(['mcp','tools.tavi','--call','longest','--input','a bbb cc']).trim(),'bbb')
  assert.match(ok(['mcp','tools.tavi','--list']),/The longest word/)
  console.log('PASS • full language: modules, classes, async, refinements, pages, property tests, effects, tasks, models, MCP and diagnostics')

  if(cached('typescript-')||process.env.TAVI_TEST_JS_BUILD==='1'){
    assert.match(ok(['check','main.tavi']),/OK main\.tavi • full language/)
    ok(['check','good.tavi']);ok(['check','page.tavi'])
    save('types.tavi',`import { files, clock } from "effects"
type Month = number where self >= 1 && self <= 12
const quarter = (m: Month) => Math.ceil(m / 3)
quarter(5)
quarter(13)
let n = 3
quarter(n)
const bad: number = "x"
/** @needs files */
function save(p: string) { files.write(p, "x"); return stamp() }
const stamp = () => clock.now()
`)
    const r=run(['check','types.tavi'])
    assert.notEqual(r.status,0)
    for(const line of ['5:9  13 is not a valid Month','7:9  Expected Month. Use Month.check(value)','8:7  Type \'string\'','save uses clock, which its @needs'])assert.ok(r.stderr.includes(line),line+'\n'+r.stderr)
    assert.equal(r.stderr.includes('4:9'),false)
    save('needs.tavi','import { files, provide, memoryFiles } from "effects"\nconst read = () => files.read("a")\nconst outer = () => read()\nconst faked = () => provide({ files: memoryFiles({ a: "" }) }, () => outer())\nlet x = faked()\n')
    const needs=ok(['check','needs.tavi','--effects'])
    assert.match(needs,/outer needs files/)
    assert.doesNotMatch(needs,/faked needs/)
    console.log('PASS • full language: strict types, refinement literals and effect reports')
  }
  if(cached('@esbuild')||readdirSyncSafe(join(cache,'@esbuild')).length||process.env.TAVI_TEST_JS_BUILD==='1'){
    // The same program in a native executable with no Node behind it.
    ok(['build','main.tavi'])
    assert.equal(execFileSync(join(dir,'out/app'),[],{cwd:dir,input:'2\n2\n',encoding:'utf8',env:{}}),expected)
    ok(['build','boom.tavi','--out','boom'])
    const crash=spawnSync(join(dir,'boom/app'),[],{encoding:'utf8'})
    assert.equal(crash.status,1);assert.match(crash.stderr,/boom 0/)
    save('node.tavi','import { createHash } from "node:crypto"\nlet h = createHash("sha1")\nprint(h.digest("hex").length)\n')
    fails(['build','node.tavi','--engine','native'],/does not have node:crypto/)
    fails(['web','node.tavi'],/node:crypto is not available/)
    ok(['web','page.tavi'])
    assert.ok(readFileSync(join(dir,'out/web/index.html'),'utf8').includes('./app.mjs'))
    // Every target of an app kit, from the kernel to the full language and back.
    ok(['new','app','kit'])
    const source=join(dir,'kit/packages/shared/main.tavi'),first=readFileSync(source,'utf8'),view=readFileSync(join(dir,'kit/apps/pwa/index.html'),'utf8')
    const app=f=>join(dir,'kit/apps',f)
    writeFileSync(source,first+'\nimport { tool } from "mcp"\nlet total = 0\nfor (const w of text.split(" ")) total += w.length\nmetric("Letters", total)\ntool("letters", "Count letters.", total)\n')
    ok(['sync','kit'])
    for(const f of ['ios/kernel.c','desktop/kernel.c','desktop/macos/kernel.c','gnome/kernel.c','android/app/src/main/kernel.c'])assert.match(readFileSync(app(f),'utf8'),/tavi_html\(void\) \{ return "\\074/,f)
    assert.ok(existsSync(app('cli/engine.c'))&&existsSync(app('pwa/app.mjs')))
    assert.equal(readFileSync(app('pwa/index.html'),'utf8'),view)
    const api=await import(pathToFileURL(app('api/server.mjs')).href)
    assert.deepEqual((await api.run('Hello Tavi')).outputs.map(o=>o.value),[2,10,10,5,9,9])
    const both=await Promise.all(['a','bb bb','ccc'].map(t=>api.run(t)))
    assert.deepEqual(both.map(r=>r.outputs.at(-1).value),[1,4,3])
    const mcp=await import(pathToFileURL(app('mcp/server.mjs')).href)
    assert.equal((await mcp.handle('tools/call',{name:'letters',arguments:{input:'ab c'}})).content[0].text,'3')
    writeFileSync(source,first)
    ok(['sync','kit'])
    assert.ok(!existsSync(app('cli/engine.c'))&&!existsSync(app('pwa/app.mjs'))&&existsSync(app('pwa/app.wasm')))
    // Names a browser has and Node does not.
    save('canvas.tavi','const paint = (c: HTMLCanvasElement) => c.getContext("2d")!.putImageData(new ImageData(1, 1), 0, 0)\nprint(typeof paint)\n')
    assert.match(ok(['check','canvas.tavi']),/OK/)
    // An npm package that loads its own files with require().
    mkdirSync(join(dir,'node_modules/old/lib'),{recursive:true})
    save('node_modules/old/package.json','{"name":"old","main":"lib/index.js"}')
    save('node_modules/old/lib/index.js','module.exports={answer:require("./deep.js").answer}\n')
    save('node_modules/old/lib/deep.js','exports.answer=42\n')
    save('old.tavi','import old from "old"\nprint(old.answer)\n')
    assert.equal(ok(['run','old.tavi']),'42\n')
    // Size: more modules, functions and output than the kernel allows by orders of magnitude.
    mkdirSync(join(dir,'lib'))
    for(let i=0;i<120;i++)save('lib/m'+i+'.tavi',(i?'import { f0 as before } from "./m'+(i-1)+'.tavi"\n':'')+Array.from({length:60},(_,j)=>'export function f'+j+'(n: number): number {\n  let t = n\n  for (let k = 0; k < 3; k++) t += k * '+j+'\n  return t\n}\n').join('')+(i?'export const chain = before\n':''))
    save('large.tavi',Array.from({length:120},(_,i)=>'import { f1 as g'+i+' } from "./lib/m'+i+'.tavi"\n').join('')+'let sum = 0\n'+Array.from({length:120},(_,i)=>'sum += g'+i+'('+i+')\n').join('')+'for (let i = 0; i < 1000; i++) print(i)\nprint("Sum", sum)\n')
    const large=ok(['run','large.tavi'])
    assert.match(large,/\n999\nSum: 7500\n$/)
    ok(['build','large.tavi','--out','large'])
    assert.equal(execFileSync(join(dir,'large/app'),{encoding:'utf8'}),large)
    console.log('PASS • full language: native executable, web app, all ten targets and back, 120 modules with 36,000 lines')
  }
}finally{rmSync(dir,{recursive:true,force:true})}
function readdirSyncSafe(path){try{return readdirSync(path)}catch{return []}}
