import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {strict as assert} from 'node:assert'
import {createRemote} from './src/remote.mjs'
const dir=mkdtempSync(join(tmpdir(),'tavi-test-'))
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
const pem=join(dir,'issuer.pem')
writeFileSync(pem,publicKey.export({format:'pem',type:'spki'}))
const origin='https://app.example',issuer='https://auth.example'
const remote=createRemote({TAVI_ORIGIN:origin,TAVI_ISSUER:issuer,TAVI_ISSUER_PEM:pem})
rmSync(dir,{recursive:true,force:true})
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
function auth(extra){
  const body=enc({typ:'at+jwt',alg:'RS256'})+'.'+enc({iss:issuer,aud:origin+'/mcp',sub:'test',scope:'tavi:run',exp:Date.now()/1000+60,...extra})
  return 'Bearer '+body+'.'+sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url')
}
async function test(authorization,path='/mcp'){
  const req={headers:{authorization,'content-type':'application/json'},method:'POST',setEncoding(){},
    async *[Symbol.asyncIterator](){yield JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}}
  return remote(path,req,{setHeader(){}},(code,body)=>[code,body])
}
assert.equal((await test(null,'/.well-known/oauth-protected-resource/mcp'))[0],200)
for(const h of [null,auth({aud:issuer}),auth({exp:0}),auth({iss:origin}),auth({})+'xx'])assert.equal((await test(h))[0],401)
assert.equal((await test(auth({scope:'other'})))[0],403)
const [code,body]=await test(auth({}))
assert.equal(code,200);assert.equal(JSON.parse(body).result.tools.length,2)
console.log('PASS • OAuth resource metadata, audience, issuer, expiry, scope and signature')
