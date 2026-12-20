import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=name=>JSON.parse(readFileSync(new URL('../bench/'+name+'.json',import.meta.url)))
const cli=read('cli-results'), scans=read('results'), http=read('http-results')
const runtimes=['Tavi','Node.js','Bun','Deno']
const languages=[...runtimes,'C','C++','Tuned C','Rust','Go','.NET','Java','Python']
function verify(samples,rounds,names){
  for(const name of names){
    assert.equal(samples[name]?.length,rounds,name+' sample count')
    assert.ok(samples[name].every(n=>Number.isFinite(n)&&n>0),name+' invalid sample')
  }
}
for(const name of ['node','bun','deno']){
  assert.ok(cli.versions[name])
  assert.equal(cli.versions[name],scans.versions[name])
  assert.equal(cli.versions[name],http.versions[name])
}
for(const key of ['startup','unicode','logs','binary'])verify(cli.cases[key].samples,cli.rounds,languages)
for(const key of ['count','words'])verify(scans.samples[key],scans.rounds*scans.per_round,languages)
for(const key of ['small file','large file','missing file'])verify(http.cases[key].samples,http.rounds,runtimes)
