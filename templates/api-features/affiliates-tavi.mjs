// The affiliates feature: @profullstack/affiliates (invite codes and affiliate codes) with the
// commission maths of @profullstack/referrals. tavi sync rewrites this file.
// It belongs to accounts, so the program needs auth() from "auth-system-tavi" as well.
// Codes and attributions live in TAVI_DATA_DIR/affiliates.sqlite when that directory is set,
// otherwise in memory. Set TAVI_PUBLIC_URL to get share links, and TAVI_ADMIN_TOKEN for the owner routes.
import {json,refuse,body,database} from './_shared.mjs'
import {Affiliates,MAX_LEVELS,sqliteStore,normalizeCode,hashCode,refFromRequest,REF_PARAM,
  buildReferralUrl,calculateReferral,DEFAULT_SPLIT} from '../vendor/affiliates/src/index.js'

// The package has one default rate: 60% for the direct referrer (DEFAULT_SPLIT). It has no default for
// deeper levels, so this plan is Tavi's: the fifth of a sale that the default split leaves over is
// halved at each further level (10%, 5%, 2.5% and so on). The total never reaches the whole sale.
const LEFT_OVER=0.2
const plan=levels=>Array.from({length:levels},(_,i)=>i?LEFT_OVER/2**i:DEFAULT_SPLIT.affiliate)

// Why the package refused an invite code, as a status and a sentence.
const refusals={
  invalid:[404,'No invite code matches that code.'],
  revoked:[410,'This invite code was withdrawn.'],
  expired:[410,'This invite code has expired.'],
  used:[409,'This invite code has already been used.'],
  self:[400,'You cannot claim your own code.'],
  already_invited:[409,'This account already came through a code. Only the first one counts.'],
  cycle:[409,'That code belongs to an account you referred.']
}

export default async function affiliates({options},config,env=process.env,shared={}){
  const base=options.path??'/affiliates',allowance=options.invites??3,levels=options.levels??1
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(base)||base.endsWith('/')||base.includes('//'))throw Error('affiliates: use a path such as "/affiliates".')
  if(!Number.isInteger(allowance)||allowance<1||allowance>1000)throw Error('affiliates: invites must be a whole number from 1 to 1000.')
  if(!Number.isInteger(levels)||levels<1||levels>MAX_LEVELS)throw Error('affiliates: levels must be a whole number from 1 to '+MAX_LEVELS+'.')
  const site=env.TAVI_PUBLIC_URL||null
  if(site){
    let address
    try{address=new URL(buildReferralUrl(site,'CODE'))}catch{}
    if(!address||!/^https?:$/.test(address.protocol))throw Error('affiliates: TAVI_PUBLIC_URL must be a full address such as https://example.com.')
  }
  const db=await database(env,'affiliates')
  // node:sqlite fits what sqliteStore expects of a handle (prepare, all, exec), so it is passed as it is.
  const store=sqliteStore(db)
  const aff=new Affiliates(store,{defaultQuota:allowance,levels:plan(levels)})
  // Create the tables now, so a database that cannot be written stops the start and not a request.
  await aff.quota('-')

  // Claims run one at a time. The package checks and then writes, and first touch must hold between the two.
  let line=Promise.resolve()
  const inTurn=work=>{
    const next=line.then(work)
    line=next.catch(()=>{})
    return next
  }
  // A POST may come without a body. With one, it has to be a JSON object.
  const fields=async request=>(await request.clone().text()).trim()?body(request):{}
  const signIn=()=>refuse(401,'Sign in first, then send Authorization: Bearer ACCESS_TOKEN.')
  const share=code=>site?buildReferralUrl(site,code):null

  const account={
    // The caller's code, link, invite allowance, the accounts they brought in and who brought them in.
    'GET ':async user=>{
      const code=await aff.affiliateCode(user.id)
      const [invites,parent,team,linked]=await Promise.all([aff.quota(user.id),aff.parentOf(user.id),aff.downline(user.id,1),store.attributedTo(user.id)])
      const byLink=new Set(linked.map(row=>row.userId))
      return json(200,{code,link:share(code),param:REF_PARAM,invites,
        invited:team.map(member=>({account:member.userId,via:byLink.has(member.userId)?'link':'invite',at:member.at})),
        referredBy:parent?{account:parent.userId,via:parent.via}:null,
        split:{affiliate:aff.split.affiliate,customer:aff.split.customer},levels:[...aff.levels]})
    },
    'GET /invites':async user=>{
      const [invites,list]=await Promise.all([aff.quota(user.id),aff.invites(user.id)])
      return json(200,{...invites,invites:list.map(invite=>({id:invite.id,used:invite.usedBy!==null,usedBy:invite.usedBy,usedAt:invite.usedAt,
        createdAt:invite.createdAt,expiresAt:invite.expiresAt,revoked:invite.revokedAt!==null,note:invite.note}))})
    },
    // The code is in this answer and nowhere else: the package stores a hash of it.
    'POST /invites':async(user,request)=>{
      const sent=await fields(request)
      if(sent instanceof Response)return sent
      let invite
      try{invite=await aff.createInvite(user.id,typeof sent.note==='string'?sent.note.slice(0,120):'')}
      catch(e){
        if(e?.message!=='no invites left')throw e
        const {total}=await aff.quota(user.id)
        return refuse(403,'You have no invites left. Each account may create '+total+'.')
      }
      const {left}=await aff.quota(user.id)
      return json(201,{code:invite.code,id:invite.id,createdAt:invite.createdAt,expiresAt:invite.expiresAt,note:invite.note,left})
    },
    // First touch: an account records once that it came through an invite code or an affiliate code.
    'POST /claim':async(user,request)=>{
      const sent=await fields(request)
      if(sent instanceof Response)return sent
      const given=typeof sent.code==='string'?sent.code:sent.code===undefined?refFromRequest(request):null
      const code=typeof given==='string'&&given.length<=64?normalizeCode(given):''
      if(!code)return refuse(400,'Send the code as {"code": "CODE"}.')
      return inTurn(async()=>{
        if(await aff.parentOf(user.id))return refuse(...refusals.already_invited)
        if(code.startsWith('INV-')){
          const result=await aff.redeemInvite(code,user.id)
          if(!result.ok)return refuse(...(refusals[result.reason]??refusals.invalid))
          return json(200,{claimed:'invite',referredBy:{account:result.inviterId,via:'invite'}})
        }
        const owner=await store.affiliateByCode(code)
        if(!owner)return refuse(404,'No affiliate code matches that code.')
        if(owner===user.id)return refuse(...refusals.self)
        const result=await aff.attribute(code,user.id)
        if(result.ok)return json(200,{claimed:'link',referredBy:{account:result.affiliateId,via:'link'}})
        return refuse(...(result.cycle?refusals.cycle:refusals.already_invited))
      })
    }
  }
  // What a sale of this amount gives the customer and each level, for a code that exists. Nothing is recorded.
  const quote=async request=>{
    const query=new URL(request.url).searchParams,amount=query.get('amount')??'',given=query.get('code')??''
    if(!/^[0-9]{1,12}$/.test(amount)||Number(amount)<1)return refuse(400,'Send amount as a whole number of cents, such as amount=1000.')
    const code=given.length<=64?normalizeCode(given):''
    if(!code)return refuse(400,'Send the code as code=CODE.')
    let kind='affiliate'
    if(code.startsWith('INV-')){
      const invite=await store.getInviteByHash(hashCode(code))
      if(!invite)return refuse(404,'No code matches that code.')
      if(invite.usedBy!==null||invite.revokedAt!==null||(invite.expiresAt!==null&&Date.now()>=invite.expiresAt))return refuse(410,'This invite code can no longer be used.')
      kind='invite'
    }else if(!(await store.affiliateByCode(code)))return refuse(404,'No code matches that code.')
    const cents=Number(amount),sale=calculateReferral(cents,aff.split)
    return json(200,{kind,amountCents:cents,discountCents:sale.discountCents,finalAmountCents:sale.finalAmountCents,commissionCents:sale.commissionCents,
      levels:aff.levels.map((rate,i)=>({level:i+1,rate,cents:calculateReferral(cents,{...aff.split,affiliate:rate}).commissionCents}))})
  }
  const owner={
    // Every account that came through a code. The package has no call for this, so it is read from its tables.
    'GET /all':async()=>{
      const rows=[
        ...db.prepare('SELECT user_id, affiliate_id, code, at FROM aff_attributions').all().map(row=>({account:String(row.user_id),referredBy:String(row.affiliate_id),via:'link',code:String(row.code),at:Number(row.at)})),
        ...db.prepare('SELECT used_by, inviter_id, used_at FROM aff_invites WHERE used_by IS NOT NULL AND legacy_dup = 0').all().map(row=>({account:String(row.used_by),referredBy:String(row.inviter_id),via:'invite',at:Number(row.used_at)}))
      ].sort((a,b)=>a.at-b.at||a.account.localeCompare(b.account))
      return json(200,{count:rows.length,attributions:rows})
    },
    // What one sale by an account would pay, level by level. The package calculates and records nothing.
    'POST /payouts':async request=>{
      const sent=await fields(request)
      if(sent instanceof Response)return sent
      if(typeof sent.account!=='string'||!/^[\w.@:-]{1,64}$/.test(sent.account))return refuse(400,'Send the buying account as {"account": "ID", "amount": CENTS}.')
      if(!Number.isInteger(sent.amount)||sent.amount<1||sent.amount>1e12)return refuse(400,'Send amount as a whole number of cents.')
      return json(200,{account:sent.account,recorded:false,...(await aff.payouts(sent.account,sent.amount))})
    }
  }

  return {
    async handle(request){
      const path=new URL(request.url).pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      // Auth may be listed after this feature, so this is asked per request and not at start.
      if(!shared.accounts)return refuse(501,'Affiliates belong to accounts. Add auth() from "auth-system-tavi" to the program.')
      const route=request.method+' '+path.slice(base.length)
      if(route==='GET /quote')return quote(request)
      if(owner[route])return shared.admin?.(request)?owner[route](request):refuse(403,'This route is for the owner. Send the value of TAVI_ADMIN_TOKEN as a Bearer token.')
      if(!account[route])return refuse(404,'Not found. Try GET '+base+' or GET '+base+'/quote?amount=1000&code=CODE.')
      const user=await shared.session(request)
      return user?account[route](user,request):signIn()
    }
  }
}
