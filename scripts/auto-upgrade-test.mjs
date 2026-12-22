// The background upgrade check: only an installed release starts one, at most once a day.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,mkdtempSync,rmSync,symlinkSync,utimesSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {autoUpgrade,prune} from '../src/auto-upgrade.mjs'
const home=mkdtempSync(join(tmpdir(),'tavi-auto-'))
try{
  const base=join(home,'tavi'),[old,now,next]=['a','b','c'].map(c=>join(base,c.repeat(64)))
  for(const dir of [old,now,next])mkdirSync(dir,{recursive:true})
  let started=0
  const start=()=>{started++}
  const stamp=join(base,'.upgrade-check')
  assert.equal(autoUpgrade(join(home,'clone'),'run',start,{}),false,'a source checkout never upgrades itself')
  assert.equal(autoUpgrade(now,'upgrade',start,{}),false,'tavi upgrade does not start a second upgrade')
  assert.equal(autoUpgrade(now,'run',start,{TAVI_NO_AUTO_UPGRADE:'1'}),false)
  assert.equal(autoUpgrade(now,'run',start,{CI:'true'}),false)
  assert.equal(started,0)
  assert.equal(existsSync(stamp),false)
  assert.equal(autoUpgrade(now+'/','run',start,{TAVI_NO_AUTO_UPGRADE:'0'}),true,'the first command checks')
  assert.equal(autoUpgrade(now,'run',start,{}),false,'a second command the same day does not')
  assert.equal(started,1)
  const yesterday=new Date(Date.now()-25*3600000)
  utimesSync(stamp,yesterday,yesterday)
  assert.equal(autoUpgrade(now,'run',start,{}),true)
  assert.equal(started,2)
  assert.equal(autoUpgrade(now,'run',()=>{throw Error('no node')},{}),false,'a failed start never breaks the command')
  const command=join(home,'bin-tavi')
  symlinkSync(join(next,'tavi'),command)
  mkdirSync(join(base,'.install.keep'))
  prune(now,command)
  assert.deepEqual([old,now,next,stamp,join(base,'.install.keep')].map(existsSync),[false,true,true,true,true])
}finally{rmSync(home,{recursive:true,force:true})}
console.log('auto-upgrade checks passed')
