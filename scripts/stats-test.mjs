import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {compile} from '../src/compiler.mjs'

const run=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',stdio:'pipe',timeout:25000})
const source=run('./tavi','-m','hqtui','stats','--source')
assert.equal(source,readFileSync('examples/machine.tavi','utf8'))
assert.throws(()=>compile(source),/Machine statistics require/)
assert.throws(()=>compile(source.replace('cores()','cores(1)'),{},undefined,true),/no arguments/)
assert.throws(()=>compile(source+'\nconst bad = await readText()',{},undefined,true),/cannot also read/)
assert.throws(()=>run('./tavi','web','examples/machine.tavi'),/Machine statistics require/)
writeFileSync('out/test/missing.tavi','import { missing } from "missing" print(missing())')
assert.throws(()=>run('./tavi','check','out/test/missing.tavi'),/Tavi \d+\.\d+\.\d+.*tavi upgrade/)
if(['linux','darwin'].includes(process.platform)){
  const shot=run('./tavi','-m','hqtui','stats','--once')
  for(const label of ['CPU','Memory','Disk here','RAM used','Logical CPUs','Load','Down','Up','Uptime'])assert.ok(shot.includes(label))
  assert.doesNotMatch(shot,/\x1b/)
  assert.match(shot,/Logical CPUs\s+\d+/)
  run('./tavi','build','examples/machine.tavi','--out','out/test/stats')
  const monitor=(...args)=>run('./out/test/stats/app',...args)
  assert.equal(monitor().match(/Tavi \/ Machine/g).length,1)
  assert.equal(monitor('--count','2','--interval','0.1').match(/Tavi \/ Machine/g).length,2)
  for(const option of [['--count','0'],['--once','--count','3'],['--interval','nan'],['--interval','0']])
    assert.throws(()=>monitor(...option),/Tavi machine stats/)
  console.log('PASS • native machine dashboard, bounded samples, redirected output and invalid flags')
}
