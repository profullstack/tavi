// Preserve raw files under out/ for the existing c0mpute job.
import {runtimeEnv} from './with-runtimes.mjs'
import {execFileSync} from 'node:child_process'
const env=runtimeEnv()
for(const task of ['stats.py','run.py','cli/run.py','loop/run.py','modules/run.py','http/run.py','report.py','javascript.mjs'])
  execFileSync(task.endsWith('.mjs')?process.execPath:'python3',['bench/'+task],{env,stdio:'inherit'})
