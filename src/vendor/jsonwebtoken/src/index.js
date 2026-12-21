// A stand-in for the part of jsonwebtoken that @profullstack/auth-system calls: sign, verify and
// decode of HS256 tokens. It is written for Tavi so the API target needs no npm install. Tokens are
// standard JWTs, so another HS256 library with the same secret reads them.
import {createHmac,timingSafeEqual} from 'node:crypto'

const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
const mac=(text,secret)=>createHmac('sha256',secret).update(text).digest()
function failure(name,message){
  const error=new Error(message)
  error.name=name
  return error
}
function seconds(value){
  if(typeof value==='number')return value
  const match=/^(\d+)\s*([smhd])?$/.exec(String(value))
  if(!match)throw failure('JsonWebTokenError','Use expiresIn in seconds, or a number with s, m, h or d')
  return Number(match[1])*({s:1,m:60,h:3600,d:86400})[match[2]??'s']
}
export function sign(payload,secret,options={}){
  if(!secret)throw failure('JsonWebTokenError','secretOrPrivateKey must have a value')
  const now=Math.floor(Date.now()/1000)
  const claims={...payload,iat:payload.iat??now}
  if(options.expiresIn!==undefined)claims.exp=claims.iat+seconds(options.expiresIn)
  const body=encode({alg:'HS256',typ:'JWT'})+'.'+encode(claims)
  return body+'.'+mac(body,secret).toString('base64url')
}
export function decode(token){
  try{
    const parts=String(token).split('.')
    return parts.length===3?JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8')):null
  }catch{return null}
}
export function verify(token,secret){
  const parts=typeof token==='string'?token.split('.'):[]
  if(parts.length!==3)throw failure('JsonWebTokenError','jwt malformed')
  let header
  try{header=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'))}catch{throw failure('JsonWebTokenError','invalid token')}
  if(header?.alg!=='HS256')throw failure('JsonWebTokenError','invalid algorithm')
  const given=Buffer.from(parts[2],'base64url'),expected=mac(parts[0]+'.'+parts[1],secret)
  if(given.length!==expected.length||!timingSafeEqual(given,expected))throw failure('JsonWebTokenError','invalid signature')
  const claims=decode(token)
  if(!claims||typeof claims!=='object')throw failure('JsonWebTokenError','invalid token')
  if(typeof claims.exp==='number'&&Math.floor(Date.now()/1000)>=claims.exp)throw failure('TokenExpiredError','jwt expired')
  return claims
}
export default {sign,verify,decode}
