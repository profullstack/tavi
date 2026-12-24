// Packages that only a full-language program can use. The compiler's kernel packages are in ../modules.mjs.
export const fullPackages=[
  {name:'test',file:'test.js',description:'Tests and property tests with shrinking for tavi test.',exports:['test','assert','equal','near','throws'],
    example:'import { test, equal } from "test"\n\ntest("reversing twice changes nothing", t => {\n  const xs = t.list(() => t.int())\n  equal([...xs].reverse().reverse(), xs)\n})\n'},
  {name:'effects',file:'effects.js',description:'Files, clock, random, env and net as services, with stand-ins for tests.',exports:['files','clock','random','env','net','provide','memoryFiles','faultyFiles','fixedClock','seededRandom','fixedEnv'],
    example:'import { files, provide, memoryFiles } from "effects"\n\nprovide({files: memoryFiles({"a.txt": "hi"})}, () => {\n  print(files.read("a.txt"))\n})\n'},
  {name:'tasks',file:'tasks.js',description:'Structured concurrency: all, race, raceOk and scope cancel and wait for the tasks they started.',exports:['all','race','raceOk','scope','sleep','timeout','TimeoutError'],
    example:'import { raceOk, sleep } from "tasks"\n\nconst winner = await raceOk([\n  async signal => { await sleep(50, signal); return "slow" },\n  async signal => { await sleep(5, signal); return "fast" }\n])\nprint(winner)\n'},
  {name:'derive',file:'derive.js',description:'Typed JSON with json<Type>() and command-line flags from their defaults with flags().',exports:['json','flags','ShapeError'],
    example:'import { json, flags } from "derive"\n\ntype Order = { id: string; items: { name: string; price: number }[] }\nconst order = json<Order>().parse(await readText())\nconst opts = flags({ currency: "USD", tax: false })\nprint(order.id, order.items.length)\nprint("Currency", opts.currency)\n'},
  {name:'verify',file:'verify.js',description:'A model checker: visit every state a model can reach and find the shortest path to a broken rule.',exports:['explore','prove','ModelError'],
    example:'import { prove } from "verify"\n\nconst report = prove({\n  init: {count: 0},\n  actions: ["add", "reset"],\n  next: (s, action) => { s.count = action === "add" ? Math.min(s.count + 1, 3) : 0 },\n  rules: {"never above 3": s => s.count <= 3}\n})\nprint("States", report.states)\n'}
]
// What the full language adds to kernel packages of the same name.
export const extras={cli:['args','exit','readLine'],ui:['state']}
