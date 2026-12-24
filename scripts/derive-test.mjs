// derive: json<Type>() from declarations, flags() from defaults, and tavi test --changed.
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {derives} from '../src/full/derive-types.mjs'
import {runSandboxed} from '../src/full/sandbox.mjs'
const dir=mkdtempSync(join(tmpdir(),'tavi-derive-')),bin=resolve('tavi')
const save=(name,text)=>writeFileSync(join(dir,name),text)
const run=(args,input='')=>spawnSync(bin,args,{cwd:dir,input,encoding:'utf8',env:{...process.env,TAVI_NO_AUTO_UPGRADE:'1'}})
try{
  const order=`import { json, flags, ShapeError } from "derive"
type Percent = number where self >= 0 && self <= 100
type Line = { name: string; price: number; tags?: string[] }
interface Base { id: string }
interface Order extends Base {
  status: "open" | "paid"
  discount?: Percent
  lines: Line[]
  note: string | null
  meta: Record<string, number>
}
const opts = flags({ currency: "USD", verbose: false, limit: 10 }, { short: { verbose: "v" } })
try {
  const o = json<Order>().parse(await readText())
  print("Order", o.id)
  print("Total " + opts.currency, o.lines.reduce((s, l) => s + l.price, 0))
  print("Keys", Object.keys(o).join(" "))
  print("Verbose", opts.verbose ? "yes" : "no")
  print("Limit", opts.limit)
  print("Rest", opts._.join(" "))
} catch (e) {
  if (e instanceof ShapeError) print("Bad", e.message)
  else throw e
}
`
  save('order.tavi',order)
  const good='{"id":"A1","status":"open","discount":10,"lines":[{"name":"tea","price":4},{"name":"cake","price":6,"tags":["sweet"]}],"note":null,"meta":{"a":1},"extra":true}'
  let r=run(['run','order.tavi','--input',good,'--','-v','--currency=EUR','--limit','3','left','over'])
  assert.equal(r.stdout,'Order: A1\nTotal EUR: 10\nKeys: id status discount lines note meta\nVerbose: yes\nLimit: 3\nRest: left over\n',r.stderr)
  for(const [input,error] of [
    ['{"id":"A1","status":"open","lines":[{"name":"tea","price":"4"}],"note":null,"meta":{}}','lines[0].price: expected number, got "4"'],
    ['{"id":"A1","status":"shut","lines":[],"note":null,"meta":{}}','status: expected "open" | "paid", got "shut"'],
    ['{"id":"A1","status":"open","discount":140,"lines":[],"note":null,"meta":{}}','discount: 140 is not a valid Percent (self >= 0 && self <= 100)'],
    ['{"status":"open","lines":[],"note":null,"meta":{}}','id: is missing'],
    ['{"id":"A1","status":"open","lines":[],"note":null,"meta":{"a":"x"}}','meta.a: expected number, got "x"'],
    ['[1]','expected an object, got an array']])
    assert.equal(run(['run','order.tavi','--input',input]).stdout.trim(),'Bad: '+error,input)
  assert.match(run(['run','order.tavi','--input',good,'--','--limit','lots']).stderr,/--limit takes a number, not "lots"/)
  assert.match(run(['run','order.tavi','--input',good,'--','--nope']).stderr,/Unknown flag --nope/)
  assert.match(run(['run','order.tavi','--','--help']).stdout,/-v, --verbose\s+\(default false\)/)
  // Mistakes are found when the program is compiled.
  save('missing.tavi','import { json } from "derive"\nlet r = json<Nowhere>()\n')
  assert.match(run(['run','missing.tavi']).stderr,/missing\.tavi:2:9  Declare Nowhere in this file/)
  save('method.tavi','import { json } from "derive"\ntype T = { a: string; go(): void }\nlet r = json<T>()\n')
  assert.match(run(['run','method.tavi']).stderr,/T\.go: methods cannot be read from JSON/)
  assert.equal(derives('let a = "json<T>()"').code,'let a = "json<T>()"')
  if(run(['check','order.tavi']).status===0){
    save('typed.tavi',order.replace('print("Order", o.id)','print("Order", o.idd)'))
    assert.match(run(['check','typed.tavi']).stderr,/Property 'idd' does not exist/)
  }
  // The same program in the sandbox and, where the engine is cached, in a native executable.
  const sandboxed=await runSandboxed(order.replace('await readText()',JSON.stringify(good)),'')
  assert.match(sandboxed.text,/^Order: A1\nTotal USD: 10/)
  if(run(['build','order.tavi']).status===0)assert.match(execFileSync(join(dir,'out/app'),['--currency','GBP'],{input:good,encoding:'utf8'}),/Total GBP: 10/)
  // tavi test --changed runs only the tests that reach a changed file.
  const git=(...a)=>execFileSync('git',a,{cwd:dir,stdio:'pipe'})
  git('init','-q');save('m.tavi','export const add = (a: number, b: number) => a + b\n');save('t.tavi','export const up = (s: string) => s.toUpperCase()\n')
  save('m.test.tavi','import { test, equal } from "test"\nimport { add } from "./m.tavi"\ntest("adds", () => equal(add(2, 2), 4))\n')
  save('t.test.tavi','import { test, equal } from "test"\nimport { up } from "./t.tavi"\ntest("ups", () => equal(up("a"), "A"))\n')
  git('add','-A');git('-c','user.email=t@t','-c','user.name=t','commit','-qm','x')
  assert.match(run(['test','--changed','m.test.tavi','t.test.tavi']).stdout,/0 of 2 test files/)
  save('m.tavi','export const add = (a: number, b: number) => b + a\n')
  r=run(['test','--changed','m.test.tavi','t.test.tavi'])
  assert.match(r.stdout,/1 of 2 test files[\s\S]*ok    adds[\s\S]*PASS • 1 passed/);assert.doesNotMatch(r.stdout,/ups/)
  console.log('PASS • derive: json<Type>() with nested, optional, literal, record and refined fields, flags(), compile errors, sandbox, native, test --changed')
}finally{rmSync(dir,{recursive:true,force:true})}
