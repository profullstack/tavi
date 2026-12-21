// tavi publish FILE.tavi and tavi install REGISTRY#NAME against local Git repositories. No network.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {chmodSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {delimiter,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-registry-test-'))
try{
  const registry=join(dir,'registry.git'),lib=join(dir,'lib'),app=join(dir,'app'),named=join(dir,'named')
  for(const each of [lib,app,named])mkdirSync(each)
  // A stand-in c0mpute CLI. STUB_SIGNED_OUT makes whoami report no session.
  const stub=join(dir,'bin')
  mkdirSync(stub)
  writeFileSync(join(stub,'c0mpute'),'#!/bin/sh\nif [ -n "$STUB_SIGNED_OUT" ]; then echo "not signed in"; exit 1; fi\necho "Test account u_test"\n')
  chmodSync(join(stub,'c0mpute'),0o755)
  const env={...process.env,PATH:stub+delimiter+process.env.PATH}
  delete env.TAVI_REGISTRY
  const run=(cwd,args,extra={})=>execFileSync(bin,args,{cwd,env:{...env,...extra},encoding:'utf8',stdio:'pipe',timeout:60000})
  execFileSync('git',['init','-q','--bare',registry])
  writeFileSync(join(lib,'double.tavi'),'function twice(n: number): number {\n  return n * 2\n}\n')

  // A dry run validates and pushes nothing. Without a registry there is nowhere to publish.
  assert.match(run(lib,['publish','double.tavi','--to',registry,'--dry-run']),/^double  sha256:[a-f0-9]{64}\nexports twice\nSigned in to c0mpute\nWould publish to /)
  // Signed out, a dry run says so and a publish stops before touching the registry.
  assert.match(run(lib,['publish','double.tavi','--to',registry,'--dry-run'],{STUB_SIGNED_OUT:'1'}),/Signed out\. Run tavi login c0mpute before publishing/)
  assert.throws(()=>run(lib,['publish','double.tavi','--to',registry],{STUB_SIGNED_OUT:'1'}),/Sign in before publishing\. Run tavi login c0mpute\./)
  assert.equal(execFileSync('git',['-C',registry,'for-each-ref'],{encoding:'utf8'}),'')
  assert.throws(()=>run(lib,['publish','double.tavi']),/Choose a registry you can push to/)
  assert.throws(()=>run(lib,['publish','double.tavi','--to','ext::sh -c id']),/Usage: tavi publish FILE\.tavi/)
  writeFileSync(join(lib,'percent.tavi'),'function f(n: number): number {\n  return n\n}\n')
  assert.throws(()=>run(lib,['publish','percent.tavi','--to',registry]),/bundled package/)

  // Publish to an empty registry, then again unchanged.
  const commit=/Published double at ([a-f0-9]{40})\ntavi install \S+#double\n$/.exec(run(lib,['publish','double.tavi','--to',registry]))[1]
  assert.match(run(lib,['publish','double.tavi','--to',registry]),new RegExp('Already published at '+commit))

  // Install pins the commit and digest. A fresh checkout restores from the pinned commit.
  run(app,['install',registry+'#double'])
  const pin=JSON.parse(readFileSync(join(app,'tavi.json'),'utf8')).dependencies.double
  assert.deepEqual(Object.keys(pin),['git','commit','sha256'])
  assert.equal(pin.commit,commit)
  writeFileSync(join(app,'main.tavi'),'import { twice } from "double"\nprint("x", twice(21))\n')
  assert.equal(run(app,['run','main.tavi']),'x: 42\n')
  writeFileSync(join(lib,'double.tavi'),'function twice(n: number): number {\n  return n + n\n}\n')
  run(lib,['publish','double.tavi'],{TAVI_REGISTRY:registry})
  rmSync(join(app,'.tavi'),{recursive:true})
  assert.equal(run(app,['install']),'Verified 1 dependencies\n')
  assert.match(run(app,['list']),new RegExp('#double  commit:'+commit))
  assert.throws(()=>run(app,['install',registry+'#double']),/Conflicting source for double/)

  // A bare name resolves through "registry" in tavi.json.
  writeFileSync(join(named,'tavi.json'),JSON.stringify({registry}))
  run(named,['install','double'])
  assert.notEqual(JSON.parse(readFileSync(join(named,'tavi.json'),'utf8')).dependencies.double.commit,commit)
  assert.throws(()=>run(named,['install','missing']),/No package missing in /)
  console.log('PASS • sign-in before module publish, publish to a Git registry, install by address and by name, pinned restore')
}finally{rmSync(dir,{recursive:true,force:true})}
