import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const usage = 'tavi -m c0mpute nodes [--from SNAPSHOT.json] [--json | --tsv | --run FILE.tavi]\n'+
  'tavi -m c0mpute git|ci|hosting|apps|storage|job ... (uses the installed c0mpute CLI and account, normal charges apply)'
const endpoint='https://c0mpute.com/api/nodes'

function run(command,args,options){
  const result=spawnSync(command,args,options)
  if(result.error?.code==='ENOENT')throw Error('Install '+command+' and make sure it is on PATH.')
  if(result.error)throw result.error
  process.exitCode=result.status??1
  return result
}
// Run the installed c0mpute CLI for other Tavi commands (deploy, CI builds).
export const c0mpute=(args,options={stdio:'inherit'})=>run('c0mpute',args,options)
export const installed=()=>spawnSync('c0mpute',['--version'],{stdio:'ignore'}).status===0
export function normalize(snapshot){
  if(!Array.isArray(snapshot?.nodes))throw Error('Expected a c0mpute snapshot with a nodes array')
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:0
  let gpu=0,gateways=0,cores=0
  const rows=snapshot.nodes.map(node=>{
    if(!node||typeof node.class!=='string')throw Error('Missing node class')
    const accelerated=/^gpu(:|$)/i.test(node.class)
    gpu+=Number(accelerated)
    gateways+=Number(!!node.gateway)
    cores+=count(node.cores)
    return [accelerated?'G':'-',node.gateway?'A':'-',count(node.cores),count(node.ram_bytes)].join('\t')+'\n'
  })
  return {tsv:rows.join(''),workers:rows.length,gpu,gateways,cores}
}
export function main([command,...args]){
  if(!command||['help','--help','-h'].includes(command))return console.log(usage)
  if(['git','ci','hosting','apps','storage','job','login','logout','whoami'].includes(command)){
    run('c0mpute',[command,...args],{stdio:'inherit'})
    return
  }
  if(command!=='nodes')throw Error(usage)
  let source,mode,file
  while(args.length){
    const flag=args.shift()
    if(flag==='--from'&&!source&&args.length)source=args.shift()
    else if(!mode&&['--json','--tsv','--run'].includes(flag)){
      mode=flag
      if(mode==='--run'&&!(file=args.shift()))throw Error(usage)
    }else throw Error(usage)
  }
  let raw
  if(source)raw=readFileSync(source,'utf8')
  else{
    const maxBuffer=8*1024*1024
    const res=run('curl',['-q','-fsSL','--proto','=https','--proto-redir','=https','--retry','1','--retry-max-time','30','--max-time','25',
      '--max-filesize',String(maxBuffer),endpoint],{maxBuffer,encoding:'utf8'})
    if(res.status)throw Error('Cannot load '+endpoint+'. Try --from snapshot.json. '+res.stderr.trim())
    raw=res.stdout
  }
  const data=JSON.parse(raw)
  const {tsv,workers,gpu,gateways,cores}=normalize(data)
  if(mode==='--json')return console.log(JSON.stringify(data))
  if(mode==='--tsv')return void process.stdout.write(tsv)
  if(mode==='--run'){
    run(process.execPath,[fileURLToPath(new URL('../tavi',import.meta.url)),'run',file],{input:tsv,stdio:['pipe','inherit','inherit']})
    return
  }
  console.log('Workers: '+workers+'\nGPU workers: '+gpu+'\nGateways: '+gateways+'\nCPU cores: '+cores)
  if(Number.isFinite(Date.parse(data.generated_at)))console.log('Snapshot: '+new Date(data.generated_at).toISOString())
}
