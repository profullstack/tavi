// tavi deploy and CI-backed tavi build, against a stand-in c0mpute executable.
// Nothing is published and no builder is contacted.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {buildMode,initCi,siteName} from '../src/deploy.mjs'

const tavi=resolve('tavi'),work=mkdtempSync(join(tmpdir(),'tavi-deploy-'))
try{
  const bin=join(work,'bin'),log=join(work,'calls.log'),project=join(work,'My App')
  mkdirSync(bin);mkdirSync(project)
  // Records each call. For `ci run` it returns what a builder would: the job's out folder.
  writeFileSync(join(bin,'c0mpute'),`#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path'),args=process.argv.slice(2)
fs.appendFileSync(process.env.STUB_LOG,JSON.stringify(args)+'\\n')
if(args[0]==='ci'&&args[1]==='run'){
  if(process.env.STUB_FAIL)process.exit(1)
  const out=path.join(args[args.indexOf('--artifacts')+1],args[args.indexOf('--job')+1],'out')
  fs.mkdirSync(out,{recursive:true})
  fs.writeFileSync(path.join(out,'kernel.c'),'// built on a builder\\n')
  fs.writeFileSync(path.join(out,'app'),'builder binary')
}
`)
  chmodSync(join(bin,'c0mpute'),0o755)
  const env={...process.env,PATH:bin+delimiter+process.env.PATH,STUB_LOG:log}
  delete env.CI;delete env.C0MPUTE_CI
  const run=(args,extra={})=>execFileSync(process.execPath,[tavi,...args],{cwd:project,env:{...env,...extra},encoding:'utf8',stdio:'pipe'})
  const calls=()=>existsSync(log)?readFileSync(log,'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(a=>a[0]!=='--version'):[]
  const reset=()=>rmSync(log,{force:true})
  writeFileSync(join(project,'main.tavi'),'const text = await readText()\nprint("Words", text.words())\n')

  // Where a build runs.
  assert.equal(buildMode([],{},project),'local')
  assert.equal(buildMode(['--ci'],{},project),'ci')
  assert.equal(buildMode(['--ci','--local'],{},project),'local')
  assert.equal(buildMode(['--ci'],{C0MPUTE_CI:'true'},project),'local')
  assert.equal(buildMode([],{},resolve('.')),'local') // This repository's own c0mpute.toml has no tavi job.
  assert.equal(siteName(join(project,'main.tavi')),'my-app')
  assert.equal(siteName('main.tavi','docs-2'),'docs-2')
  assert.throws(()=>siteName('main.tavi','Bad_Name'),/--name/)

  // A project with no tavi job compiles here and never calls c0mpute ci.
  assert.match(run(['build','main.tavi']),/out[\\/]app/)
  assert.equal(execFileSync(join(project,'out/app'),{input:'one two three',encoding:'utf8'}).trim(),'Words: 3')
  assert.deepEqual(calls(),[])

  // --ci adds the job once, sends the file and flags to the builder and brings the result back.
  rmSync(join(project,'out'),{recursive:true})
  assert.match(run(['build','main.tavi','--ci','--static','--out','dist']),/dist[\\/]app/)
  assert.equal(readFileSync(join(project,'dist/app'),'utf8'),'builder binary')
  const [ci]=calls()
  assert.deepEqual(ci.slice(0,4),['ci','run','--job','tavi'])
  assert.ok(ci.includes('TAVI_BUILD_FILE=main.tavi')&&ci.includes('TAVI_BUILD_ARGS=--static'))
  const toml=readFileSync(join(project,'c0mpute.toml'),'utf8')
  assert.match(toml,/^\[ci\.jobs\.tavi\]$/m)
  assert.match(toml,/tavi build \\"\$TAVI_BUILD_FILE\\" \$TAVI_BUILD_ARGS --local --out out/)
  assert.equal(initCi(project),false)

  // With the job present, a plain build uses CI. --local and a CI job itself compile here.
  reset()
  run(['build','main.tavi'])
  assert.equal(calls().length,1)
  reset()
  run(['build','main.tavi','--local'])
  run(['build','main.tavi'],{C0MPUTE_CI:'true'})
  assert.deepEqual(calls(),[])
  assert.equal(execFileSync(join(project,'out/app'),{input:'a b',encoding:'utf8'}).trim(),'Words: 2')
  assert.throws(()=>run(['build','main.tavi'],{STUB_FAIL:'1'}),/c0mpute CI build failed/)
  assert.throws(()=>run(['build','../outside.tavi','--ci']))

  // An existing c0mpute.toml keeps its content when the job is added.
  const other=join(work,'other');mkdirSync(other)
  writeFileSync(join(other,'c0mpute.toml'),'[ci]\nimage = "node:22"\n\n[ci.jobs.test]\nrun = ["node test.mjs"]')
  assert.equal(initCi(other),true)
  assert.match(readFileSync(join(other,'c0mpute.toml'),'utf8'),/node test\.mjs"\]\n\n\[ci\.jobs\.tavi\]/)

  // Deploy builds the web app and publishes that folder through c0mpute hosting.
  reset()
  const dry=run(['deploy','--dry-run','--domain','app.example.org']).trim()
  assert.equal(dry,'c0mpute hosting publish --name my-app --domain app.example.org '+join(project,'out/web'))
  assert.ok(existsSync(join(project,'out/web/app.wasm'))&&existsSync(join(project,'out/web/index.html')))
  assert.deepEqual(calls(),[])
  run(['deploy','main.tavi','--name','demo','--out','site'])
  assert.deepEqual(calls(),[['hosting','publish','--name','demo',join(project,'site/web')]])
  assert.throws(()=>run(['deploy','--bogus']),/Usage: tavi deploy/)
  console.log('PASS • c0mpute deploy, CI build hand-off, job setup, local fallbacks and dry run')
}finally{rmSync(work,{recursive:true,force:true})}
