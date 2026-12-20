// End-to-end process times, including stdin and stdout. Separately label
// a specialized, precompiled device implementation of the same task.
import {spawnSync,execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {cpus,platform,arch} from 'node:os'
import {resolve} from 'node:path'
import {performance} from 'node:perf_hooks'
const dir=resolve('out/js-bench'),tavi=resolve('tavi')
mkdirSync(dir,{recursive:true})
const js=dir+'/lines.mjs',ts=dir+'/lines.mts',device=dir+'/device.ts'
const code=`import {readFileSync} from 'node:fs'
const b=readFileSync(0)
let lines=0
for(let i=0;i<b.length;i++)if(b[i]===10)lines++
console.log(lines)
`
writeFileSync(js,code)
writeFileSync(ts,code.replace('lines=0','lines:number=0'))
writeFileSync(device,`import {lineBreaks} from 'tavi:text'
const input: string = await readText()
console.log(lineBreaks(input))
`)
execFileSync(tavi,['build',device,'--local','--out',dir],{stdio:'pipe'})
const runners={'Tavi device binary':[dir+'/app'],'Tavi JS':[tavi,'run',js],'Node JS':[process.execPath,js],'Tavi TS':[tavi,'run',ts],'Node TS':[process.execPath,ts]}
const report={cpu:cpus()[0].model,platform:platform()+' '+arch(),versions:{node:process.version,tavi:execFileSync(tavi,['--version'],{encoding:'utf8'}).trim()},cases:{}}
for(const tool of ['bun','deno']){
  const probe=spawnSync(tool,['--version'],{encoding:'utf8'})
  if(probe.status!==0){console.log('Skipped '+tool+' (unavailable)');continue}
  report.versions[tool]=probe.stdout.split('\n')[0]
  for(const [name,file] of [['JS',js],['TS',ts]])runners[tool+' '+name]=[tool,'run',file]
}
let seed=205
const random=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n)
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
console.log(report.cpu,report.versions)
for(const lines of [1,65536]){
  const input=Buffer.from('one two three!!\n'.repeat(lines))
  const samples=report.cases[input.length]={}
  const names=Object.keys(runners)
  for(const name of names)samples[name]=[]
  for(let i=-2;i<15;i++){
    for(let k=names.length-1;k>0;k--){const j=random(k+1);[names[k],names[j]]=[names[j],names[k]]}
    for(const name of names){
      const [file,...args]=runners[name],start=performance.now()
      const r=spawnSync(file,args,{input,encoding:'utf8',timeout:15000})
      const ms=performance.now()-start
      if(r.status!==0||r.stdout!==lines+'\n')throw Error(name+' gave unexpected output: '+(r.error||r.stderr||r.stdout))
      if(i>=0)samples[name].push(ms)
    }
  }
  console.log('LF count, '+input.length+' bytes, 15 launches after two warmups. Median ms')
  for(const [name,values] of Object.entries(samples))console.log(name.padEnd(20),median(values).toFixed(2))
}
writeFileSync('out/js-results.json',JSON.stringify(report,null,2)+'\n')
