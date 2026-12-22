// The webhooks feature: @profullstack/webhooks sending a signed run.completed event after every run.
// tavi sync rewrites this file. Endpoints, the outbox and the delivery log live in
// TAVI_DATA_DIR/webhooks.sqlite when that directory is set, otherwise in memory.
// The owner (Authorization: Bearer $TAVI_ADMIN_TOKEN) manages endpoints that receive every run.
// With the auth feature on, a signed-in account manages its own endpoints and receives its own runs.
// Endpoint URLs must be https and public. WEBHOOKS_ALLOW_PRIVATE=1 also accepts http and private
// addresses, for development and tests only.
import {randomUUID} from 'node:crypto'
import {json,refuse,bearer,database} from './_shared.mjs'
import {Webhooks,webhooksApi,sqliteStore,schemaSql,TEST_EVENT} from '../vendor/webhooks/src/index.js'

const RUN_EVENT='run.completed'
// The package keys endpoints by one owner string. The owner of the server has a fixed one.
const OWNER='owner'
const accountOwner=id=>'account:'+id

// The package answers {error: "short text"}. Turn its text into a sentence for our error shape.
function sentence(message,base){
  const text=String(message??'').trim()
  if(!text||text==='not found')return 'Not found. The routes are listed under GET '+base+'.'
  if(text.startsWith('url: '))return 'The URL was refused: '+text.slice(5)+'.'
  return text[0].toUpperCase()+text.slice(1)+'.'
}

export default async function webhooks({options},config,env=process.env,shared={}){
  const base=options.path??'/webhooks'
  if(!/^\/[a-z0-9][a-z0-9/-]{0,62}$/.test(base)||base.endsWith('/')||['/run','/health'].includes(base))throw Error('Use a webhooks path such as "/webhooks"')
  const open=env.WEBHOOKS_ALLOW_PRIVATE==='1'
  if(open)console.warn('webhooks: WEBHOOKS_ALLOW_PRIVATE=1, so endpoints may use http and private addresses. Do not set it in production.')
  const db=await database(env,'webhooks')
  for(const sql of schemaSql('sqlite'))db.exec(sql)
  const hooks=new Webhooks({
    store:sqliteStore(db,{migrate:false}),
    source:env.TAVI_PUBLIC_URL||'urn:tavi:api',
    eventTypes:[RUN_EVENT,TEST_EVENT],
    guard:open?{allowHttp:true,allowPrivate:true}:{},
    log:line=>console.warn(line)
  })
  // Sends what is due every five seconds, and again right after each run. The package unrefs its
  // timer, so the loop never keeps the process alive.
  hooks.start()
  hooks.timer?.unref?.()

  const owners=new WeakMap()
  const api=webhooksApi(hooks,{basePath:base,owner:request=>owners.get(request)})

  // Whose endpoints this request works on, or a Response that refuses it.
  async function ownerOf(request){
    if(shared.admin?.(request)){
      // The owner may name an account to see or remove what that account registered.
      const account=new URL(request.url).searchParams.get('account')
      if(account===null)return OWNER
      return /^[\w.@:-]{1,64}$/.test(account)?accountOwner(account):refuse(400,'The account id is not valid.')
    }
    // Asked on every request: another feature may turn accounts on after this one started.
    if(shared.accounts){
      const user=await shared.session?.(request)
      if(user?.id)return accountOwner(user.id)
      return refuse(401,'Sign in first, then send Authorization: Bearer ACCESS_TOKEN.')
    }
    return bearer(request)
      ?refuse(403,'That token may not manage webhooks. Send the owner token.')
      :refuse(401,'Send Authorization: Bearer TOKEN with the owner token.')
  }

  return {
    async handle(request){
      const path=new URL(request.url).pathname.replace(/\/+$/,'')
      if(path!==base&&!path.startsWith(base+'/'))return null
      const who=await ownerOf(request)
      if(who instanceof Response)return who
      // A secret is shown when it is made and never again. Rotate it to get a new one.
      if(/^\/[^/]+\/secret$/.test(path.slice(base.length)))return refuse(404,'A secret is shown once, when the endpoint is created or rotated. POST '+base+'/ID/rotate makes a new one.')
      owners.set(request,who)
      const reply=await api(request)
      if(!reply)return null
      const answer=await reply.json().catch(()=>({}))
      return reply.ok?json(reply.status,answer):refuse(reply.status,sentence(answer?.error,base))
    },
    // After a run: queue one run.completed event for the owner's endpoints and, when the caller is
    // signed in, for that account's endpoints. Only the outbox rows are written here. Sending happens
    // in the background, so a slow or failing endpoint cannot delay or fail the run.
    async ran({result,user,accounts}){
      try{
        const account=accounts&&user?.id?String(user.id):null
        const data={title:config.title,outputs:(result.outputs??[]).map(({label,value})=>({label,value})),...(account?{account}:{})}
        const id=randomUUID()
        await hooks.emit(OWNER,RUN_EVENT,data,{id})
        if(account)await hooks.emit(accountOwner(account),RUN_EVENT,data,{id})
      }catch(e){
        console.error('webhooks: the run.completed event was not queued.',e)
      }
    }
  }
}
