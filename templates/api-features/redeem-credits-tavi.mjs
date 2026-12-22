// The credits feature: @profullstack/redeem-credits charging each run of the program to an account.
// tavi sync rewrites this file. It needs the auth feature in the same program, because credits belong
// to accounts. Codes and balances live in TAVI_DATA_DIR/credits.sqlite when that directory is set,
// otherwise in memory. Owner routes need TAVI_ADMIN_TOKEN (24 or more characters).
import {json,refuse,body,database} from './_shared.mjs'
import {Credits,sqliteStore} from '../vendor/redeem-credits/src/index.js'

const UNIT='credits'
// The ledger source of the credits an account gets the first time it is seen.
const WELCOME='first-seen'
// How long a run that passed the check keeps its credits held while its body arrives.
const HOLD_MS=15000
const NEEDS_AUTH='Credits belong to accounts. Add auth() from "auth-system-tavi" to the program.'
const SIGN_IN='Sign in first and send Authorization: Bearer ACCESS_TOKEN.'
const OWNER='Only the owner may do this. Send Authorization: Bearer with the value of TAVI_ADMIN_TOKEN.'
const count=n=>n+(n===1?' credit':' credits')
// Why the package refused a code, as a status and a sentence.
const refusals={
  invalid:[404,'No such code.'],
  already_redeemed:[409,'This account has already redeemed that code.'],
  used_up:[409,'That code has been used up.'],
  expired:[410,'That code has expired.'],
  revoked:[410,'That code has been withdrawn.']
}

// What the owner asked to mint, checked, or a sentence that says what to fix.
function mintRequest(input,now){
  const amount=input.credits,monthly=input.monthly??false,months=input.months??null,codes=input.count??1,uses=input.uses??1
  if(typeof amount!=='number'||!(amount>0&&amount<=1e9))return 'Give credits as a positive number.'
  if(typeof monthly!=='boolean')return 'Give monthly as true or false.'
  if(months!==null&&(!monthly||!Number.isInteger(months)||months<1||months>1200))return 'Give months as a whole number from 1 to 1200, together with monthly: true.'
  if(!Number.isInteger(codes)||codes<1||codes>100)return 'Give count as a whole number from 1 to 100.'
  if(!Number.isInteger(uses)||uses<1||uses>1e6)return 'Give uses as a whole number from 1 to 1000000.'
  let expiresAt=null
  if(input.expires!==undefined&&input.expires!==null){
    expiresAt=typeof input.expires==='number'?input.expires:typeof input.expires==='string'?Date.parse(input.expires):NaN
    if(!Number.isFinite(expiresAt)||expiresAt<=now)return 'Give expires as a future date such as "2027-12-31T00:00:00Z", or as milliseconds since 1970.'
  }
  if(input.label!==undefined&&(typeof input.label!=='string'||!input.label.trim()||input.label.length>80))return 'Give label as text of up to 80 characters.'
  return {codes,options:{grant:{unit:UNIT,amount,every:monthly?'month':null,months},maxRedemptions:uses,expiresAt,...(input.label?{label:input.label.trim()}:{}),createdBy:'owner'}}
}

export default async function credits({options},config,env=process.env,shared={}){
  const base=options.path??'/credits',cost=options.perRun??1,gift=options.grant??0
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(base)||base.endsWith('/')||['/run','/health','/openapi'].some(taken=>base===taken||base.startsWith(taken+'/')))
    throw Error('Use a path such as "/credits" for the path setting of credits')
  // sqliteStore takes a database with exec() and prepare(), which is what DatabaseSync from node:sqlite has.
  const db=await database(env,'credits')
  db.exec('PRAGMA busy_timeout=5000')
  const ledger=new Credits(sqliteStore(db))

  // One piece of work at a time per account, so a check and the spend that follows it never interleave
  // with another request of the same account in this process.
  const queues=new Map()
  const alone=(id,work)=>{
    const result=(queues.get(id)??Promise.resolve()).then(()=>work())
    const tail=result.catch(()=>{})
    queues.set(id,tail)
    tail.then(()=>{if(queues.get(id)===tail)queues.delete(id)})
    return result
  }

  // The first-seen grant. The ledger is the record of who had it, so a restart does not give it twice.
  const seen=new Set()
  const welcome=async id=>{
    if(!gift||seen.has(id))return
    if(!(await ledger.history(id,UNIT)).some(entry=>entry.kind==='grant'&&entry.source===WELCOME))
      await ledger.grant(id,{unit:UNIT,amount:gift},WELCOME)
    seen.add(id)
  }

  // Runs that passed the check and have not been charged yet. Each holds the cost of one run.
  const holds=new Map(),byRequest=new WeakMap()
  const release=(id,hold)=>{
    clearTimeout(hold.timer)
    const set=holds.get(id)
    if(set?.delete(hold)&&!set.size)holds.delete(id)
  }
  const hold=(id,request)=>{
    const entry={id}
    entry.timer=setTimeout(()=>release(id,entry),HOLD_MS)
    entry.timer.unref?.()
    if(!holds.has(id))holds.set(id,new Set())
    holds.get(id).add(entry)
    byRequest.set(request,entry)
  }

  const routes={
    'GET ':async request=>{
      const user=await shared.session(request)
      if(!user)return refuse(401,SIGN_IN)
      return alone(user.id,async()=>{
        await welcome(user.id)
        return json(200,{account:user.id,balance:await ledger.balance(user.id,UNIT),perRun:cost})
      })
    },
    'POST /redeem':async request=>{
      const user=await shared.session(request)
      if(!user)return refuse(401,SIGN_IN)
      const input=await body(request)
      if(input instanceof Response)return input
      if(typeof input.code!=='string'||!input.code.trim()||input.code.length>80)return refuse(400,'Send the code as text, such as {"code": "CR-7K3M-QX9D-2F8H-W4TN"}.')
      return alone(user.id,async()=>{
        await welcome(user.id)
        const done=await ledger.redeem(input.code,user.id)
        if(!done.ok){
          const [status,message]=refusals[done.reason]??[400,'That code cannot be redeemed.']
          return refuse(status,message)
        }
        return json(200,{redeemed:{credits:done.grant.amount,monthly:done.grant.every==='month',months:done.grant.months??null},balance:await ledger.balance(user.id,UNIT)})
      })
    },
    'POST /mint':async request=>{
      if(!shared.admin(request))return refuse(403,OWNER)
      const input=await body(request)
      if(input instanceof Response)return input
      const wanted=mintRequest(input,Date.now())
      if(typeof wanted==='string')return refuse(400,wanted)
      const codes=[]
      for(let i=0;i<wanted.codes;i++){
        const made=await ledger.mint(wanted.options)
        codes.push({code:made.code,id:made.id,label:made.label,credits:made.grant.amount,monthly:made.grant.every==='month',months:made.grant.months??null,
          uses:made.maxRedemptions,expires:made.expiresAt===null?null:new Date(made.expiresAt).toISOString()})
      }
      // Only the hash of a code is stored, so this answer is the one time a code can be read.
      return json(201,{codes})
    },
    'POST /grant':async request=>{
      if(!shared.admin(request))return refuse(403,OWNER)
      const input=await body(request)
      if(input instanceof Response)return input
      if(typeof input.account!=='string'||!/^[\w.@:-]{1,128}$/.test(input.account))return refuse(400,'Give account as the id of an account, as GET /auth/me shows it.')
      if(typeof input.credits!=='number'||!(input.credits>0&&input.credits<=1e9))return refuse(400,'Give credits as a positive number.')
      return alone(input.account,async()=>{
        await ledger.grant(input.account,{unit:UNIT,amount:input.credits},'owner')
        return json(200,{account:input.account,granted:input.credits,balance:await ledger.balance(input.account,UNIT)})
      })
    }
  }

  return {
    async handle(request){
      const path=new URL(request.url).pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      // auth may load after this feature, so whether it is on is asked per request.
      if(!shared.accounts)return refuse(501,NEEDS_AUTH)
      const route=routes[request.method+' '+path.slice(base.length)]
      return route?route(request):refuse(404,'Not found. Try GET '+base+' or POST '+base+'/redeem.')
    },
    // POST /run: the caller must be signed in and hold the cost of one run that no other run is using.
    async guard(request,{user}){
      if(!shared.accounts)return refuse(501,NEEDS_AUTH)
      if(!user)return refuse(401,SIGN_IN)
      return alone(user.id,async()=>{
        await welcome(user.id)
        const balance=await ledger.balance(user.id,UNIT),held=(holds.get(user.id)?.size??0)*cost
        if(balance-held+1e-9<cost)
          return refuse(402,'A run costs '+count(cost)+' and the balance is '+count(balance)+'.'+(held?' Runs in progress hold '+count(held)+' of it.':'')+' Redeem a code with POST '+base+'/redeem.')
        hold(user.id,request)
        return null
      })
    },
    // After a run that completed: charge it. The spend is a compare-and-swap in the package, so it refuses
    // instead of taking a balance below zero. A refused charge withholds the result of the run.
    async ran({result,user,request}){
      if(!shared.accounts||!user)return
      const charged=await alone(user.id,async()=>{
        try{return await ledger.spend(user.id,UNIT,cost,'run')}
        catch(e){
          console.error(e)
          return null
        }finally{
          const entry=request&&byRequest.get(request)
          if(entry)release(user.id,entry)
        }
      })
      // The server answers a thrown message with status 400, so these are sentences for the caller.
      if(!charged)throw Error('The run could not be charged, so its result is withheld. Try again.')
      if(!charged.ok)throw Object.assign(Error('The run was not charged and its result is withheld. A run costs '+count(cost)+' and the balance is '+count(charged.balance)+'.'),{status:402})
      result.credits={spent:cost,balance:charged.balance}
    }
  }
}
