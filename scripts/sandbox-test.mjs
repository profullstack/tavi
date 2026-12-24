// The sandbox that hosted tavi_run and the Playground use for full-language programs.
import assert from 'node:assert/strict'
import {runSandboxed} from '../src/full/sandbox.mjs'
import {dispatch} from '../src/mcp.mjs'
const run=(source,input='',o={})=>runSandboxed(source,input,{timeoutMs:3000,...o})
let r=await run('let n = 0\nfor (const w of (await readText()).split(" ")) n++\nprint("Words", n)\nprint(new TextDecoder().decode(new TextEncoder().encode("é山😀")))','one two three')
assert.deepEqual([r.ok,r.text],[true,'Words: 3\né山😀'])
r=await run('import { sortBy } from "stl"\nimport { raceOk, sleep } from "tasks"\nimport { prove } from "verify"\nprint(sortBy([3, 1]))\nprint(await raceOk([async s => { await sleep(50, s); return "slow" }, async () => "fast"]))\nprint(prove({ init: { n: 0 }, actions: ["a"], next: (s: { n: number }) => { s.n = Math.min(s.n + 1, 3) } }).states)')
assert.equal(r.text,'Item[0]: 1\nItem[1]: 3\nfast\n4')
r=await run('let x = 0\nwhile (true) x++',' ',{timeoutMs:600})
assert.deepEqual([r.ok,r.stopped],[false,'time'])
r=await run('for (;;) print("a long line of output, over and over")','',{outputBytes:4096})
assert.equal(r.stopped,'output');assert.ok(r.text.length<4200&&r.text.endsWith('[Output stopped at 4096 bytes]'))
const began=Date.now()
r=await run('const a: string[] = []\nfor (;;) a.push("x".repeat(100000) + a.length)','',{timeoutMs:5000})
assert.equal(r.stopped,'memory');assert.ok(Date.now()-began<4000,'a run out of memory stops at once');assert.match(r.text,/memory limit\]$/)
r=await run('let a = 1\nthrow new Error("boom " + a)')
assert.equal(r.ok,false);assert.match(r.text,/Error: boom 1\n\s+at .*program\.js:2:/)
for(const source of ['let f = (() => {}).constructor\nprint(f("return 1")())','let g = globalThis["ev" + "al"]\nprint(g("1"))','let f = (async () => {}).constructor\nprint(await f("return 1")())','let F = Function\nprint(new F("return 1")())']){
  r=await run(source);assert.equal(r.ok,false,source);assert.match(r.text,/Code from strings is not available/,source)
}
for(const [source,error] of [['let m = "qjs:std"\nlet s = await import(m)',/quoted package name/],['import * as std from "qjs:std"\nlet a = std',/Only Tavi packages/],['import { readFileSync } from "node:fs"\nprint(readFileSync("/etc/passwd"))',/Only Tavi packages/]])
  await assert.rejects(run(source),error)
r=await run('import { files } from "effects"\nlet t = ""\ntry { t = files.read("/etc/passwd") } catch (e) { t = (e as Error).message }\nprint(t)')
assert.match(r.text,/no files here/i)
// The MCP tool: kernel programs as before, full-language ones through the sandbox.
const call=(source,input='')=>dispatch('tools/call',{name:'tavi_run',arguments:{source,input}})
assert.equal(call('const t = await readText()\nprint(t.words())','a b').content[0].text,'2')
const reply=await call('let total = 0\nfor (const c of await readText()) total += c === "a" ? 1 : 0\nprint("A", total)','banana')
assert.deepEqual(reply,{content:[{type:'text',text:'A: 3'}]})
assert.equal((await call('let a = 1\nthrow new Error("no")')).isError,true)
assert.match(call('const s: string = 3\nprint(s)').content[0].text,/Expected string/)
console.log('PASS • sandbox: full-language runs, packages, time, output and string-code limits, refused imports, MCP tavi_run')
