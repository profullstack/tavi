// Run the shipped checks from any directory without writing to the installation directory.
import {cpSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'

export function checkRelease(root,command) {
  const cwd=mkdtempSync(join(tmpdir(),'tavi-'+command+'-'))
  try {
    for(const name of ['tavi','package.json','src','modules','templates','examples','scripts','bench','test.mjs'])
      cpSync(join(root,name),join(cwd,name),{recursive:true})
    const test=command==='test'
    const run=spawnSync(test?process.execPath:'python3',[test?'test.mjs':'bench/run.py'],{cwd,stdio:'inherit'})
    if(run.error)throw run.error
    process.exitCode=run.status??1
  } finally {
    rmSync(cwd,{recursive:true,force:true})
  }
}
