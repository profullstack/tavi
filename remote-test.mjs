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
// Public mode: no sign-in, a limit per address, and pages only from our own origins.
const open=createRemote({TAVI_ORIGIN:origin,TAVI_STATIC_ORIGIN:'https://site.example',TAVI_MCP_PUBLIC:'1',TAVI_MCP_RPM:'3'})
const call=(message,headers={},method='POST',path='/mcp',now=1e12)=>open(path,{headers:{'content-type':'application/json','x-forwarded-for':'203.0.113.9',...headers},method,setEncoding(){},
  async *[Symbol.asyncIterator](){yield JSON.stringify(message)}},{setHeader(){}},(code,body)=>[code,body],now)
const run={jsonrpc:'2.0',id:7,method:'tools/call',params:{name:'tavi_run',arguments:{source:'const text = await readText() print("Words", text.words())',input:'one two three'}}}
const ran=await call(run)
assert.equal(ran[0],200);assert.equal(JSON.parse(ran[1]).result.content[0].text,'Words: 3')
assert.equal((await call({jsonrpc:'2.0',method:'notifications/initialized'}))[0],202)
assert.equal((await call(run,{},'GET'))[0],405)
// The fourth request from one address inside a minute is refused; another address still gets through.
assert.equal((await call(run))[0],429)
assert.equal((await call(run,{'x-forwarded-for':'198.51.100.1, 203.0.113.77'}))[0],200)
// A caller cannot pick its own address by sending the header: the last entry is the proxy's.
assert.equal((await call(run,{'x-forwarded-for':'198.51.100.2, 203.0.113.9'}))[0],429)
// A new minute starts a new count.
assert.equal((await call(run,{},'POST','/mcp',1e12+60001))[0],200)
assert.equal((await call(run,{origin:'https://evil.example','x-forwarded-for':'203.0.113.50'}))[0],403)
assert.equal((await call(run,{origin:'https://site.example','x-forwarded-for':'203.0.113.51'}))[0],200)
assert.equal((await call(run,{},'GET','/.well-known/oauth-protected-resource/mcp'))[0],404)
assert.equal(createRemote({TAVI_MCP_PUBLIC:'1'}),null)
console.log('PASS • OAuth resource metadata, audience, issuer, expiry, scope and signature; public mode, its limits and origins')
