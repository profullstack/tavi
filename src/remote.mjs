// Stateless HTTP MCP resource server, in one of two modes.
//
// OAuth (TAVI_ISSUER, TAVI_ISSUER_PEM): trust only the configured issuer key. The external
// authorization server handles login, PKCE and token issuance.
//
// Public (TAVI_MCP_PUBLIC=1): no sign-in, so any MCP client can connect with only the URL.
// That is safe to offer because the two tools do nothing but check or run a small program
// in WebAssembly with no host imports: source is capped at 16384 characters, input at 65536,
// and the kernel language has no loops, recursion or network. Full-language programs run in
// src/full/sandbox.mjs: QuickJS in WASI, no network or files, with time, memory and output limits. What stands in for sign-in is
// a request limit per address and for the whole server.
import {createPublicKey,verify} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {dispatch} from './mcp.mjs'
export function createRemote(env=process.env) {
  const open=env.TAVI_MCP_PUBLIC==='1'
  if(!env.TAVI_ORIGIN||(!open&&(!env.TAVI_ISSUER||!env.TAVI_ISSUER_PEM)))return null
  const origin=new URL(env.TAVI_ORIGIN)
  if(origin.protocol!=='https:'||origin.origin!==env.TAVI_ORIGIN)throw Error('Expected an HTTPS origin')
  // A browser page may call this only from the server's own origin or the static site's.
  const pages=new Set([origin.origin,env.TAVI_STATIC_ORIGIN].filter(Boolean))
  if(open)return publicHandler(pages,env)
  const issuer=new URL(env.TAVI_ISSUER)
  if(issuer.protocol!=='https:'||issuer.search||issuer.hash)throw Error('Expected HTTPS origin and HTTPS issuer')
  const audience=origin.origin+'/mcp'
  const metadata=origin.origin+'/.well-known/oauth-protected-resource/mcp'
  const key=createPublicKey(readFileSync(env.TAVI_ISSUER_PEM))
  if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)throw Error('Supply the RSA public key of the issuer')
  function access(header){
    try{
      if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(header))return 401
      const [h,p,s]=header.slice(7).split('.')
      const head=JSON.parse(Buffer.from(h,'base64url'))
      if(head.alg!=='RS256'||head.typ!=='at+jwt'||head.crit)return 401
      if(!verify('RSA-SHA256',Buffer.from(h+'.'+p),key,Buffer.from(s,'base64url')))return 401
      const claims=JSON.parse(Buffer.from(p,'base64url')),now=Date.now()/1000
      if(!claims.sub||claims.iss!==env.TAVI_ISSUER||claims.aud!==audience||!Number.isFinite(claims.exp)||claims.exp<=now)return 401
      if(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||now<claims.nbf))return 401
      return typeof claims.scope==='string'&&claims.scope.split(' ').includes('tavi:run')?200:403
    }catch{return 401}
  }
  return async function handle(path,req,res,send){
    res.setHeader('Cache-Control','no-store')
    const json=(code,data)=>send(code,JSON.stringify(data),'application/json')
    if(path==='/.well-known/oauth-protected-resource/mcp')
      return json(200,{resource:audience,authorization_servers:[env.TAVI_ISSUER],scopes_supported:['tavi:run'],bearer_methods_supported:['header']})
    if(req.headers.origin && !pages.has(req.headers.origin))return send(403)
    const code=access(req.headers.authorization)
    if(code!==200){
      res.setHeader('WWW-Authenticate','Bearer resource_metadata="'+metadata+'", scope="tavi:run"'+(code===403?', error="insufficient_scope"':''))
      return send(code)
    }
    return answer(req,send,json)
  }
}
// One JSON-RPC message in, one JSON answer out. No session and no event stream.
async function answer(req,send,json){
  if(req.method!=='POST')return send(405)
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415)
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>262144)return send(413)}
  let msg
  try{msg=JSON.parse(raw)}catch{return send(400)}
  if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string')return send(400)
  if(msg.id===undefined)return send(202)
  const result=await dispatch(msg.method,msg.params??{})
  return json(200,{jsonrpc:'2.0',id:msg.id,...(result?{result}:{error:{code:-32601,message:'Method not found'}})})
}
function publicHandler(pages,env){
  // Requests a minute: one address, and everyone together. Fixed one-minute windows.
  const perAddress=Number(env.TAVI_MCP_RPM)>0?Number(env.TAVI_MCP_RPM):120
  const total=perAddress*20
  let start=0,all=0
  const seen=new Map()
  function allowed(address,now=Date.now()){
    if(now-start>=60000){start=now;all=0;seen.clear()}
    const n=(seen.get(address)??0)+1
    // An address list that large within a minute is someone rotating addresses: stop counting new ones.
    if(seen.size<50000||seen.has(address))seen.set(address,n)
    return ++all<=total&&n<=perAddress
  }
  return async function handle(path,req,res,send,now){
    res.setHeader('Cache-Control','no-store')
    const json=(code,data)=>send(code,JSON.stringify(data),'application/json')
    // No OAuth here, and saying so with a 404 is what tells a client not to start a sign-in.
    if(path!=='/mcp')return send(404)
    if(req.headers.origin && !pages.has(req.headers.origin))return send(403)
    // The proxy in front adds the caller as the last entry. Earlier entries are the caller's own claim.
    const address=String(req.headers['x-forwarded-for']??'').split(',').pop().trim()||req.socket?.remoteAddress||'unknown'
    if(!allowed(address,now)){
      res.setHeader('Retry-After','60')
      return send(429,'Too many requests. Try again in a minute.')
    }
    return answer(req,send,json)
  }
}
