// Every server feature in one program: they must load together, keep to their own routes,
// and each add its part to one run.
import assert from 'node:assert/strict'
import {readdirSync} from 'node:fs'
import {join} from 'node:path'
import {withServer} from './_harness.mjs'
import {modules} from '../../src/modules.mjs'

const statements={'affiliates-tavi':'affiliates({invites: 2})','api-key-manager-tavi':'apiKeys()','auth-system-tavi':'auth()','checkout-tavi':'checkout({}, {Pro: 2900})',
  'contact-form-tavi':'contactForm()','keys-tavi':'keys()','leaderboard-tavi':'leaderboard({}, {Words: "Most words"})','profile-tavi':'profile()','redeem-credits-tavi':'credits({perRun: 1})',
  'sealed-secrets-tavi':'vault()','throttle-tavi':'throttle({limit: 500})','webhooks-tavi':'webhooks()','notifications-tavi':'notifications()'}
const features=modules.filter(m=>m.feature)
// A new feature has to be added here, so it is always tried beside the others.
for(const m of features)assert.ok(statements[m.name],'Add '+m.name+' to scripts/features/zz-combined-test.mjs')
const program=features.map(m=>'import { '+m.builtins[0]+' } from "'+m.name+'"').join('\n')+'\nconst text = await readText()\n'+features.map(m=>statements[m.name]).join('\n')+'\nprint("Words", text.words())\n'
const admin='combined-test-admin-token-0123456789'
await withServer(program,{TAVI_ADMIN_TOKEN:admin},async server=>{
  assert.deepEqual(readdirSync(join(server.api,'features')).filter(n=>n.endsWith('-tavi.mjs')).sort(),features.map(m=>m.name+'.mjs').sort())
  assert.equal((await server.get('/health')).status,200)
  const made=await (await server.post('/auth/register',{email:'ada@example.com',password:'Correct-Horse-9',name:'Ada'})).json()
  const token={authorization:'Bearer '+made.tokens.accessToken}
  // Credits cost one per run, so a new account is refused until the owner grants some.
  assert.equal((await server.post('/run',{input:'one two three'},token)).status,402)
  assert.equal((await server.post('/credits/grant',{account:made.user.id,credits:3},{authorization:'Bearer '+admin})).status,200)
  const ran=await server.post('/run',{input:'one two three'},token)
  assert.equal(ran.status,200)
  const result=await ran.json()
  assert.deepEqual(result.outputs,[{label:'Words',value:3}])
  assert.deepEqual(result.credits,{spent:1,balance:2})
  assert.equal(result.leaderboard.player,made.user.id)
  // Each feature answers on its own path and none takes another's.
  for(const [path,status] of [['/leaderboard',200],['/credits',200],['/profile',200],['/affiliates',200],['/vault',200],['/api-keys',200],['/webhooks',200],
    ['/checkout',200],['/checkout/plans.json',200],['/contact',200],['/keys/verify',200],['/auth/me',200],['/openapi.json',200]])
    assert.equal((await server.get(path,token)).status,status,path)
  assert.equal((await server.get('/nothing-here',token)).status,404)
  // Signed out, a run is refused by credits and nothing is charged.
  assert.equal((await server.post('/run',{input:'x'})).status,401)
  assert.equal((await (await server.get('/credits',token)).json()).balance,2)
})
console.log('PASS • every server feature in one program: '+features.length+' features load together, one run is charged and ranked, each keeps its own routes')
