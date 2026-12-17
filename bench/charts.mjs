// Time the C layout function only. No window, text formatting, painting or file I/O.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
const dir=mkdtempSync(join(tmpdir(),'tavi-layout-'))
const run=(cmd,...args)=>execFileSync(cmd,args,{cwd:dir,encoding:'utf8'})
try{
  const points=Array.from({length:1024},(_,i)=>((i*127)%199)-99)
  writeFileSync(join(dir,'layout.tavi'),'import {lineChart} from "charts"\nlineChart("Trend",['+points+'])')
  run(fileURLToPath(new URL('../tavi',import.meta.url)),'build','layout.tavi')
  writeFileSync(join(dir,'test.c'),'#define _POSIX_C_SOURCE 200809L\n#include "kernel.h"\n#include <stdio.h>\n#include <time.h>\n#include <assert.h>\n'+
    'double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+1e-9*t.tv_nsec;}\n'+
    'int main(void){double y[2049];for(int j=0;j<12;j++){double a=now();for(int i=0;i<10000;i++)tavi_chart_layout(0,NULL,y);double b=now();assert(y[0]==-99&&y[1024]==0&&y[2048]==0.5);if(j)printf("%.3f\\n",(b-a)*100);}}')
  run(process.env.CC||'cc','-std=c11','-O3','-Iout','test.c','out/kernel.c','-o','measure')
  const results=run('./measure').trim().split('\n').map(Number).sort((a,b)=>a-b)
  console.log('C layout only · 1,024 points · median of 11 batches of 10,000 calls · '+results[5]+' µs/call')
}finally{rmSync(dir,{recursive:true,force:true})}
