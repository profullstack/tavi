// Sign in to the services Tavi drives. Each service's own CLI runs its OAuth flow
// and keeps its own session. Tavi never sees a password, token or key.
import {spawnSync} from 'node:child_process'

export const services={
  coinpay:{name:'CoinPay',bin:'coinpay',install:'https://coinpayportal.com',
    login:args=>['login',...args.filter(a=>a==='--device')],logout:['logout'],whoami:['auth','me'],
    // coinpay prints an error and still exits 0 when there is no session.
    signedOut:/not authenticated|^\s*error\b/im},
  c0mpute:{name:'c0mpute',bin:'c0mpute',install:'https://c0mpute.com',
    login:()=>['login'],logout:['logout'],whoami:['whoami'],
    signedOut:/not signed in|not logged in|no account|^\s*error\b/im}
}
const names=Object.keys(services)
export const usage='Usage: tavi login '+names.join('|')+' [--device]   Sign in with the service\'s own OAuth 2.1 flow\n'+
  '       tavi logout '+names.join('|')+'\n'+
  '       tavi whoami ['+names.join('|')+']\n'+
  'CoinPay opens a browser, or prints a code with --device or over SSH. c0mpute prints a code to approve on c0mpute.com.'

function run(service,args,options){
  const r=spawnSync(service.bin,args,options)
  if(r.error?.code==='ENOENT')throw Error('Install the '+service.name+' CLI from '+service.install+' and make sure '+service.bin+' is on PATH.')
  if(r.error)throw r.error
  return r
}
function pick(name){
  if(!Object.hasOwn(services,name??''))throw Error(usage)
  return services[name]
}

// True when the service's CLI reports a signed-in account.
export function signedIn(name,env=process.env){
  const service=pick(name)
  const r=run(service,service.whoami,{encoding:'utf8',env,stdio:['ignore','pipe','pipe']})
  return r.status===0&&!service.signedOut.test(r.stdout+r.stderr)
}

export function session(action,name,args=[],env=process.env){
  if(action==='whoami'&&!name){
    for(const each of names){
      let state
      try{state=signedIn(each,env)?'signed in':'signed out. Run tavi login '+each}catch(e){state='CLI not installed'}
      console.log(services[each].name+': '+state)
    }
    return
  }
  const service=pick(name)
  if(args.some(a=>a!=='--device')||(args.length&&action!=='login'))throw Error(usage)
  const r=run(service,action==='login'?service.login(args):service[action],{stdio:'inherit',env})
  process.exitCode=r.status??1
  if(action==='login'&&r.status===0&&!signedIn(name,env)){
    process.exitCode=1
    throw Error(service.name+' did not finish signing in. Run tavi login '+name+' again.')
  }
}
