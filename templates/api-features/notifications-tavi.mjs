// The notifications feature: @profullstack/notifications sending Web Push from the API target.
// tavi sync rewrites this file. Subscriptions live in TAVI_DATA_DIR/push.sqlite when that directory
// is set, otherwise in memory. Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT. The server
// never makes keys itself, because subscriptions made against keys it forgot would stop working.
// Make a pair once with the package's own function, from the folder that holds server.mjs:
//   node -e "import('./vendor/notifications/src/server.js').then(m=>console.log(m.generateVapidKeys()))"
// The package has no index file, so its server file is imported by its own path.
import {readFileSync} from 'node:fs'
import {BlockList,isIP} from 'node:net'
import {createECDH} from 'node:crypto'
import {lookup} from 'node:dns/promises'
import {json,refuse,body,database} from './_shared.mjs'
import {vapidKeysFromEnv,vapidPublicKeyResponse,parseSubscription,sendPushToMany} from '../vendor/notifications/src/server.js'

const vendored=name=>readFileSync(new URL('../vendor/notifications/src/'+name,import.meta.url),'utf8')
// Every name the package's vapidKeysFromEnv reads. VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are the usual two.
const KEY_NAMES=['VAPID_PUBLIC_KEY','NEXT_PUBLIC_VAPID_PUBLIC_KEY','PUBLIC_VAPID_KEY','VAPID_PUBLIC','VAPID_PRIVATE_KEY','PRIVATE_VAPID_KEY','VAPID_PRIVATE']
const NOT_SET='Push is not set up on this server. Set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT.'
const MOST=10000,TOGETHER=50

// Addresses a push service never has: this machine, private networks, link-local and reserved ranges.
const inside=new BlockList()
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',3]])
  inside.addSubnet(net,bits,'ipv4')
// An IPv4 address written inside an IPv6 one (::ffff:127.0.0.1) is matched by the IPv4 rules above.
for(const [net,bits] of [['::',127],['fc00::',7],['fe80::',10],['ff00::',8],['64:ff9b::',96]])
  inside.addSubnet(net,bits,'ipv6')
const blocked=address=>inside.check(address,isIP(address)===6?'ipv6':'ipv4')
// True when the host of an endpoint is a public address, or a name that resolves only to public addresses.
async function publicHost(hostname){
  const host=hostname.replace(/^\[|\]$/g,'').toLowerCase()
  if(isIP(host))return !blocked(host)
  if(!host.includes('.')||/(^|\.)(localhost|local|internal|lan|home|arpa)\.?$/.test(host))return false
  const found=await lookup(host,{all:true}).catch(()=>[])
  return found.length>0&&found.every(({address})=>!blocked(address))
}

// The keys and the contact subject, checked once at start. Null when no key is set at all.
function vapid(env){
  const keys=vapidKeysFromEnv(env)
  if(!keys){
    if(KEY_NAMES.some(name=>typeof env[name]==='string'&&env[name].trim()))throw Error('Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY. Only one of them is set.')
    return null
  }
  const decode=text=>/^[A-Za-z0-9_-]+={0,2}$/.test(text)?Buffer.from(text.replace(/=+$/,''),'base64url'):Buffer.alloc(0)
  const point=decode(keys.publicKey),scalar=decode(keys.privateKey)
  let pair=point.length===65&&point[0]===4&&scalar.length===32
  if(pair){
    try{
      const curve=createECDH('prime256v1')
      curve.setPrivateKey(scalar)
      pair=curve.getPublicKey().equals(point)
    }catch{pair=false}
  }
  if(!pair)throw Error('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not one P-256 key pair in base64url. Make a new pair with generateVapidKeys.')
  const subject=(env.VAPID_SUBJECT??'').trim()
  if(!/^mailto:[^@\s]+@[^@\s]+$/.test(subject)&&!(URL.canParse(subject)&&new URL(subject).protocol==='https:'))
    throw Error('Set VAPID_SUBJECT to a mailto: address or an https: URL. Push services use it to reach the owner of this server.')
  return {keys,subject}
}

const text=(value,most)=>typeof value==='string'&&value.length<=most
// A notification from the owner's JSON: {title, body, url}. A string is returned when a field is wrong.
function message(input){
  if(!text(input.title,120)||!input.title.trim())return 'Send a title of 1 to 120 characters.'
  if(!text(input.body,500))return 'Send a body of up to 500 characters.'
  if(input.url!==undefined&&!(text(input.url,500)&&/^(\/(?!\/)|https:\/\/)/.test(input.url)))return 'Use a url that starts with / or https://.'
  return {title:input.title,body:input.body,...(input.url===undefined?{}:{url:input.url})}
}

export default async function notifications({options},config,env=process.env,shared={}){
  const base=options.path??'/push'
  if(!/^\/[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/.test(base)||base.length>64||['/run','/health'].includes(base))
    throw Error('Use a notifications path such as "/push": lowercase letters, digits and dashes after a leading slash, and not /run or /health.')
  const push=vapid(env),open=env.PUSH_ALLOW_PRIVATE==='1'
  if(open)console.warn('notifications: PUSH_ALLOW_PRIVATE=1 lets subscriptions point at private addresses. Use it for testing only.')
  const db=await database(env,'push')
  db.exec('CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, account TEXT, created INTEGER NOT NULL)')
  db.exec('CREATE INDEX IF NOT EXISTS push_account ON push_subscriptions (account)')
  const forget=endpoint=>db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint).changes>0
  const rows=account=>(account===undefined?db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions').all()
    :db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE account = ?').all(account))
    .map(row=>({endpoint:row.endpoint,keys:{p256dh:row.p256dh,auth:row.auth}}))
  // The host is checked again on every send, and a redirect is not followed, so a stored endpoint
  // cannot be pointed at a private address later.
  const guarded=async(url,init)=>{
    if(!open&&!(await publicHost(new URL(url).hostname)))throw Error('The endpoint is not a public address.')
    return fetch(url,{...init,redirect:'manual'})
  }
  // Send one notification to a list of subscriptions, a few at a time, and drop the ones that are gone.
  async function deliver(list,payload){
    const count={sent:0,failed:0,removed:0}
    for(let i=0;i<list.length;i+=TOGETHER){
      const results=await sendPushToMany(list.slice(i,i+TOGETHER),payload,{keys:push.keys,subject:push.subject,fetch:guarded,
        onGone:endpoint=>{if(forget(endpoint))count.removed++}})
      for(const result of results)result.sent?count.sent++:count.failed++
    }
    return count
  }
  const script={'content-type':'text/javascript; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'}
  const client=vendored('client.js')
  // The package's classic worker file only defines the handlers. One more line installs them, so the
  // file is a complete service worker. Service-Worker-Allowed lets a page register it for the whole site.
  const worker=vendored('sw-classic.js')+'\nself.PushHandlers.installPushHandlers(self);\n'
  const routes={
    'GET /key':async()=>push?vapidPublicKeyResponse(push.keys):refuse(501,NOT_SET),
    'GET /client.js':async()=>new Response(client,{headers:script}),
    'GET /sw.js':async()=>new Response(worker,{headers:{...script,'service-worker-allowed':'/'}}),
    async 'POST /subscribe'(request){
      if(!push)return refuse(501,NOT_SET)
      const input=await body(request)
      if(input instanceof Response)return input
      const subscription=parseSubscription(input)
      if(!subscription||!URL.canParse(subscription.endpoint))return refuse(400,'Send a PushSubscription as JSON: an https endpoint and keys with p256dh and auth.')
      if(!open&&!(await publicHost(new URL(subscription.endpoint).hostname)))return refuse(400,'The endpoint has to be a public https address.')
      // Whether accounts exist is asked now, because auth may be created after this feature.
      const user=shared.accounts?await shared.session(request):null
      const known=!!db.prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ?').get(subscription.endpoint)
      if(!known&&db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n>=MOST)return refuse(503,'This server holds as many subscriptions as it accepts.')
      // The latest call decides whose subscription it is: a signed-in caller's account, or nobody's.
      db.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth, account, created) VALUES (?, ?, ?, ?, ?) '+
        'ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, account = excluded.account')
        .run(subscription.endpoint,subscription.keys.p256dh,subscription.keys.auth,user?.id??null,Math.floor(Date.now()/1000))
      return json(known?200:201,{subscribed:true,created:!known,account:!!user})
    },
    async 'POST /unsubscribe'(request){
      const input=await body(request)
      if(input instanceof Response)return input
      if(!text(input.endpoint,2000)||!input.endpoint)return refuse(400,'Send the endpoint of the subscription to remove.')
      return json(200,{removed:forget(input.endpoint.trim())})
    },
    async 'POST /send'(request){
      if(!shared.admin?.(request))return refuse(403,'Only the owner can send. Use Authorization: Bearer TAVI_ADMIN_TOKEN.')
      if(!push)return refuse(501,NOT_SET)
      const input=await body(request)
      if(input instanceof Response)return input
      const payload=message(input)
      if(typeof payload==='string')return refuse(400,payload)
      if(input.account!==undefined&&!(text(input.account,200)&&input.account))return refuse(400,'Use the id of one account for account, or leave it out to send to everyone.')
      return json(200,await deliver(rows(input.account),payload))
    }
  }
  return {
    async handle(request){
      const path=new URL(request.url).pathname
      if(path!==base&&!path.startsWith(base+'/'))return null
      const route=routes[(request.method==='HEAD'?'GET':request.method)+' '+path.slice(base.length)]
      return route?route(request):refuse(404,'Not found. Try GET '+base+'/key or POST '+base+'/subscribe.')
    },
    // With onRun, a signed-in account hears about each run it completes. The push is started after
    // the run has been answered and nothing waits for it, so it cannot fail or slow the run.
    ran({result,user,accounts}){
      if(!options.onRun||!push||!accounts||typeof user?.id!=='string')return
      const first=result.outputs?.[0]
      const payload={title:String(result.title??config.title).slice(0,120),body:first?(first.label+': '+first.value).slice(0,500):''}
      setImmediate(()=>{
        Promise.resolve().then(()=>deliver(rows(user.id),payload)).catch(()=>console.warn('notifications: the push for a run could not be sent.'))
      })
    }
  }
}
