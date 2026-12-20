// Run the shipped checks from any directory without writing to the installation directory.
import {cpSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'

export function checkRelease(root,command,mode='all') {
  const cwd=mkdtempSync(join(tmpdir(),'tavi-'+command+'-'))
  try {
    for(const name of ['tavi','package.json','src','modules','templates','examples','scripts','bench','test.mjs'])
      cpSync(join(root,name),join(cwd,name),{recursive:true})
    const test=command==='test'
    const jobs={js:['bench/javascript.mjs'],charts:['bench/charts.mjs'],all:['bench/run.py','bench/cli/run.py'],scans:['bench/run.py'],cli:['bench/cli/run.py']}
    if(!test&&!Object.hasOwn(jobs,mode))throw Error('Usage: tavi bench [all|scans|cli|charts]')
    for(const script of test?['test.mjs']:jobs[mode]){
      const run=spawnSync(script.endsWith('.mjs')?process.execPath:'python3',[script],{cwd,stdio:'inherit'})
      if(run.error)throw run.error
      process.exitCode=run.status??1
      if(process.exitCode)break
    }
  } finally {
    rmSync(cwd,{recursive:true,force:true})
  }
}
