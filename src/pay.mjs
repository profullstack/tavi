// tavi pay: x402 payments under a budget that holds across runs, for a CoinPay account.
// Sign-in is CoinPay's own OAuth flow (src/login.mjs). An x402 payment is a signature
// from the paying address, so setup creates a payer key on this machine and you fund
// its address from your CoinPay wallet. Signing is done by @profullstack/x402-client
// through npx. This file adds the settings, the spending record and the rule that
// every payment is recorded.
import {chmodSync,existsSync,mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {session,signedIn} from './login.mjs'

const client=['npx','--yes','@profullstack/x402-client@0.4']
const usage='Usage: tavi pay login [--device]     Sign in to CoinPay (OAuth 2.1). Also logout and whoami\n'+
  '       tavi pay setup --budget USD [--per day|month|total] [--max USD] [--pay-to ADDRESS]... [--network CAIP2]...\n'+
  '       tavi pay URL [--dry-run]      Pay the x402 offer at URL inside the budget\n'+
  '       tavi pay fetch URL            Fetch URL with a pass on file, paying only when asked\n'+
  '       tavi pay status [--json]      Budget, spending and recent payments\n'+
  'Setup needs a CoinPay sign-in. It creates a payer key on this machine and prints its address.\n'+
  'Send USDC on Base to that address from your CoinPay wallet. Only what you send there can be spent.\n'+
  '--max caps one payment. --pay-to and --network limit who and where it pays (default network eip155:8453, Base).'

export const configPath=(env=process.env)=>env.TAVI_PAY_CONFIG||join(env.XDG_CONFIG_HOME||join(homedir(),'.config'),'tavi','pay.json')
const ledgerPath=file=>file.replace(/\.json$/,'')+'-ledger.json'
const money=n=>'$'+(Math.round(n*1e6)/1e6).toFixed(2)
const usd=(flag,text)=>{
  const n=Number(text)
  if(!/^\d+(\.\d{1,6})?$/.test(text??'')||!(n>0)||n>1e6)throw Error(flag+' needs a positive dollar amount, such as 5 or 0.50')
  return n
}
function save(file,value){
  mkdirSync(dirname(file),{recursive:true,mode:0o700})
  writeFileSync(file,JSON.stringify(value,null,2)+'\n',{mode:0o600})
  chmodSync(file,0o600)
}
function load(env){
  const file=configPath(env)
  if(!existsSync(file))throw Error('No payment settings yet. Run tavi pay login, then tavi pay setup --budget USD.')
  return {file,config:JSON.parse(readFileSync(file,'utf8'))}
}
const ledger=file=>existsSync(ledgerPath(file))?JSON.parse(readFileSync(ledgerPath(file),'utf8')):[]

// The start of the current budget period in UTC, as an ISO string. Entries on or after it count.
export function periodStart(per,now=new Date()){
  if(per==='total')return ''
  return new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),per==='day'?now.getUTCDate():1)).toISOString()
}
export function spent(entries,per,now=new Date()){
  const from=periodStart(per,now)
  return entries.filter(e=>e.at>=from).reduce((sum,e)=>sum+e.amountUsd,0)
}
function x402(args,config,env,withKey=true){
  const r=spawnSync(client[0],[...client.slice(1),...args,...(withKey?['--key-file',config.keyFile]:[])],{encoding:'utf8',env,stdio:['ignore','pipe','pipe']})
  if(r.error?.code==='ENOENT')throw Error('npx was not found. Install Node.js with npm.')
  if(r.error)throw r.error
  return r
}
const limits=config=>[...config.payTo.flatMap(a=>['--pay-to',a]),...config.networks.flatMap(n=>['--network',n])]

function setup(args,env){
  const opts={per:'month',payTo:[],networks:[]}
  for(let i=0;i<args.length;i++){
    const flag=args[i]
    const value=()=>{if(!args[i+1]||args[i+1].startsWith('--'))throw Error('Missing value for '+flag);return args[++i]}
    if(flag==='--key-file')opts.keyFile=resolve(value())
    else if(flag==='--budget')opts.budgetUsd=usd(flag,value())
    else if(flag==='--max')opts.maxUsd=usd(flag,value())
    else if(flag==='--per'){opts.per=value();if(!['day','month','total'].includes(opts.per))throw Error('--per takes day, month or total')}
    else if(flag==='--pay-to'){const a=value();if(!/^0x[0-9a-fA-F]{40}$/.test(a))throw Error('--pay-to needs a 0x address');opts.payTo.push(a)}
    else if(flag==='--network'){const n=value();if(!/^[a-z0-9]+:[a-zA-Z0-9]+$/.test(n))throw Error('--network needs a CAIP-2 id, such as eip155:8453');opts.networks.push(n)}
    else throw Error(usage)
  }
  if(!opts.budgetUsd)throw Error(usage)
  if(!signedIn('coinpay',env))throw Error('Sign in to CoinPay first: tavi pay login')
  const file=configPath(env)
  if(!opts.keyFile){
    // Keep the payer key from an earlier setup so its address and balance stay the same.
    opts.keyFile=existsSync(file)?JSON.parse(readFileSync(file,'utf8')).keyFile:join(dirname(file),'pay.key')
    if(!existsSync(opts.keyFile)){
      mkdirSync(dirname(opts.keyFile),{recursive:true,mode:0o700})
      writeFileSync(opts.keyFile,'0x'+randomBytes(32).toString('hex')+'\n',{mode:0o600,flag:'wx'})
    }
  }
  if(!existsSync(opts.keyFile))throw Error('Key file not found: '+opts.keyFile)
  if(process.platform!=='win32'&&statSync(opts.keyFile).mode&0o077)throw Error('Other users can read '+opts.keyFile+'. Run chmod 600 on it first.')
  opts.maxUsd=Math.min(opts.maxUsd??1,opts.budgetUsd)
  if(!opts.networks.length)opts.networks=['eip155:8453']
  const r=x402(['address'],opts,env)
  const address=r.stdout.trim()
  if(r.status!==0||!/^0x[0-9a-fA-F]{40}$/.test(address))throw Error('That key file does not hold a usable private key. '+r.stderr.trim())
  save(file,{...opts,address})
  console.log('Paying from '+address+'\nSend USDC on Base to that address from your CoinPay wallet.\nBudget '+money(opts.budgetUsd)+(opts.per==='total'?' in total':' per '+opts.per)+', at most '+money(opts.maxUsd)+' per payment\n'+
    'Networks: '+opts.networks.join(', ')+'\nPayees: '+(opts.payTo.length?opts.payTo.join(', '):'any. Add --pay-to to pin them')+'\nSaved '+file)
}

function status(args,env){
  const {file,config}=load(env),entries=ledger(file)
  const used=spent(entries,config.per),left=Math.max(0,config.budgetUsd-used)
  if(args.includes('--json'))return console.log(JSON.stringify({...config,keyFile:undefined,spentUsd:used,remainingUsd:left,payments:entries.slice(-20)},null,2))
  console.log('Paying from '+config.address+'\nBudget '+money(config.budgetUsd)+(config.per==='total'?' in total':' per '+config.per)+
    ': '+money(used)+' spent, '+money(left)+' left\nAt most '+money(config.maxUsd)+' per payment on '+config.networks.join(', ')+
    '\nPayees: '+(config.payTo.length?config.payTo.join(', '):'any'))
  for(const e of entries.slice(-5))console.log(e.at.slice(0,16).replace('T',' ')+'  '+money(e.amountUsd)+(e.unconfirmed?' (unconfirmed)':'')+'  '+e.origin)
}

// The only place a payment is made. It is recorded before this returns.
function pay(url,config,file,env,dry=false){
  if(!URL.canParse(url)||!/^https?:$/.test(new URL(url).protocol))throw Error('Pay an http or https URL')
  const entries=ledger(file),left=config.budgetUsd-spent(entries,config.per)
  const cap=Math.min(config.maxUsd,left)
  if(!(cap>0))throw Error('Budget used: '+money(config.budgetUsd)+(config.per==='total'?' in total':' per '+config.per)+'. Raise it with tavi pay setup.')
  const args=['pay',url,'--max-usd',String(cap),'--budget-usd',String(cap),...limits(config)]
  if(dry){console.log(client.join(' ')+' '+args.join(' ')+' --key-file <saved>\n'+money(left)+' of '+money(config.budgetUsd)+' left');return null}
  const r=x402(args,config,env)
  if(r.status!==0)throw Error('Not paid. '+(r.stderr.trim()||r.stdout.trim()))
  let receipt=null
  try{receipt=JSON.parse(r.stdout)}catch{}
  // A payment that went through without a readable receipt still counts, at the most it could have cost.
  const known=Number.isFinite(receipt?.amountUsd)&&receipt.amountUsd>=0
  const entry={at:new Date().toISOString(),origin:new URL(url).origin,url,amountUsd:known?receipt.amountUsd:cap,payTo:receipt?.payTo,network:receipt?.network,...(known?{}:{unconfirmed:true})}
  save(ledgerPath(file),[...entries,entry])
  console.error('Paid '+money(entry.amountUsd)+(known?'':' (assumed, no receipt)')+' for '+entry.origin+'. '+money(Math.max(0,left-entry.amountUsd))+' left.')
  return receipt
}

async function fetchPaid(url,config,file,env){
  const origin=new URL(url).origin
  const passFor=()=>{
    const r=x402(['passes','--json'],config,env,false)
    const pass=r.status===0?JSON.parse(r.stdout||'{}')[origin]:null
    return pass&&(!pass.expires||Date.parse(pass.expires)>Date.now())?pass:null
  }
  // Fetch here, not through the client, so this step can never spend.
  const get=pass=>fetch(url,{headers:pass?{[pass.header]:pass.token}:{},redirect:'follow'})
  let pass=passFor(),res=await get(pass)
  if(res.status===402){
    pay(url,config,file,env)
    pass=passFor()
    if(!pass)throw Error('Paid, but the site issued no pass for '+origin)
    res=await get(pass)
  }
  process.stdout.write(await res.text())
  if(res.status>=400){console.error('HTTP '+res.status);process.exitCode=1}
}

export async function main(command,args,env=process.env){
  if(!command||['help','--help','-h'].includes(command))return console.log(usage)
  if(['login','logout','whoami'].includes(command))return session(command,'coinpay',args,env)
  if(command==='setup')return setup(args,env)
  if(command==='status')return status(args,env)
  const {file,config}=load(env)
  if(command==='fetch'){
    if(args.length!==1||!URL.canParse(args[0]))throw Error(usage)
    return fetchPaid(args[0],config,file,env)
  }
  if(!URL.canParse(command)||args.some(a=>a!=='--dry-run'))throw Error(usage)
  const receipt=pay(command,config,file,env,args.includes('--dry-run'))
  if(receipt)console.log(JSON.stringify(receipt,null,2))
}
