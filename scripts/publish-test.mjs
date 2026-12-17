// tavi publish against a stand-in npx. Nothing is uploaded.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {chmodSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-publish-'))
try{
  const stub=join(dir,'bin'),log=join(dir,'calls.log')
  mkdirSync(stub)
  writeFileSync(join(stub,'npx'),'#!/usr/bin/env node\nrequire("node:fs").appendFileSync(process.env.STUB_LOG,JSON.stringify(process.argv.slice(2))+"\\n")\n')
  chmodSync(join(stub,'npx'),0o755)
  const clean={...process.env,PATH:stub+delimiter+process.env.PATH,STUB_LOG:log}
  for(const name of ['EXTENSION_ID','PUBLISHER_ID','CLIENT_ID','CLIENT_SECRET','REFRESH_TOKEN','WEB_EXT_API_KEY','WEB_EXT_API_SECRET'])delete clean[name]
  const tavi=(args,env={})=>execFileSync(bin,args,{cwd:dir,env:{...clean,...env},encoding:'utf8',stdio:'pipe',timeout:30000})
  const calls=()=>existsSync(log)?readFileSync(log,'utf8').trim().split('\n').map(l=>JSON.parse(l)):[]
  tavi(['new','extension','clip'])
  tavi(['new','cli','tool'])
  const app=join(dir,'clip/apps/extension')

  // A dry run prints the upload command and the credentials still missing. It uploads nothing.
  assert.equal(tavi(['publish','chrome','clip','--dry-run']),
    'Synced extension\nnpx --yes chrome-webstore-upload-cli@4 --source '+app+'\nSet before publishing: EXTENSION_ID, PUBLISHER_ID, CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN\n')
  assert.match(tavi(['publish','firefox','clip','--dry-run','--unlisted'],{WEB_EXT_API_KEY:'k',WEB_EXT_API_SECRET:'s'}),
    /npx --yes web-ext@10 sign --channel unlisted --source-dir \S+apps\/extension --artifacts-dir \S+clip\/out\/firefox\nCredentials found/)
  assert.deepEqual(calls(),[])

  // Without credentials a real publish stops before running anything.
  assert.throws(()=>tavi(['publish','chrome','clip']),/Set EXTENSION_ID, PUBLISHER_ID, CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN/)
  assert.throws(()=>tavi(['publish','firefox','clip'],{WEB_EXT_API_KEY:'k'}),/Set WEB_EXT_API_SECRET/)
  assert.deepEqual(calls(),[])

  // With credentials it syncs the project, then runs the store's tool on the package.
  const source=join(dir,'clip/packages/shared/main.tavi')
  writeFileSync(source,readFileSync(source,'utf8').replace(/screen\("[^"]*"/,'screen("Clip Count"'))
  const chrome={EXTENSION_ID:'e',PUBLISHER_ID:'p',CLIENT_ID:'c',CLIENT_SECRET:'s',REFRESH_TOKEN:'r'}
  tavi(['publish','chrome','clip','--upload-only'],chrome)
  tavi(['publish','firefox','clip'],{WEB_EXT_API_KEY:'k',WEB_EXT_API_SECRET:'s'})
  assert.equal(JSON.parse(readFileSync(join(app,'manifest.json'),'utf8')).name,'Clip Count')
  assert.deepEqual(calls(),[['--yes','chrome-webstore-upload-cli@4','upload','--source',app],
    ['--yes','web-ext@10','sign','--channel','listed','--source-dir',app,'--artifacts-dir',join(dir,'clip/out/firefox')]])

  // Wrong project, unknown store and stores that are not supported yet.
  assert.throws(()=>tavi(['publish','chrome','tool','--dry-run']),/needs a project with the extension target/)
  for(const store of ['play','appstore','nope'])assert.throws(()=>tavi(['publish',store,'clip']),/Google Play and the App Store are not supported yet/)
  assert.throws(()=>tavi(['publish','firefox','clip','--upload-only']),/Usage: tavi publish/)
  assert.match(tavi(['publish','--help']),/Usage: tavi publish chrome\|firefox/)
  console.log('PASS • store publish dry run, credential checks, sync before upload and unsupported stores')
}finally{rmSync(dir,{recursive:true,force:true})}
