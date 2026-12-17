// Stateless HTTP MCP resource server. Trust only the configured issuer key.
// The external OAuth authorization server handles login, PKCE and token issuance.
import {createPublicKey,verify} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {dispatch} from './mcp.mjs'
export function createRemote(env=process.env) {
  if(!env.TAVI_ISSUER||!env.TAVI_ORIGIN||!env.TAVI_ISSUER_PEM)return null
  const origin=new URL(env.TAVI_ORIGIN)
  const issuer=new URL(env.TAVI_ISSUER)
  if(origin.protocol!=='https:'||issuer.protocol!=='https:'||origin.origin!==env.TAVI_ORIGIN||issuer.search||issuer.hash)throw Error('Expected HTTPS origin and HTTPS issuer')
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
    if(req.headers.origin && req.headers.origin!==origin.origin)return send(403)
    const code=access(req.headers.authorization)
    if(code!==200){
      res.setHeader('WWW-Authenticate','Bearer resource_metadata="'+metadata+'", scope="tavi:run"'+(code===403?', error="insufficient_scope"':''))
      return send(code)
    }
    if(req.method!=='POST')return send(405)
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415)
    let raw=''
    req.setEncoding('utf8')
    for await(const chunk of req){raw+=chunk;if(raw.length>262144)return send(413)}
    let msg
    try{msg=JSON.parse(raw)}catch{return send(400)}
    if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string')return send(400)
    if(msg.id===undefined)return send(202)
    const result=dispatch(msg.method,msg.params??{})
    return json(200,{jsonrpc:'2.0',id:msg.id,...(result?{result}:{error:{code:-32601,message:'Method not found'}})})
  }
}
