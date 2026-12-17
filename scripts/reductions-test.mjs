import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {compile} from '../src/compiler.mjs'
import {streamable} from '../src/reductions.mjs'
const tmp='out/test/reductions'
const src='out/test/reductions.tavi'
const sample='const text = await readText()\n'
const counters='print(text.words()) print(text.length) print(text.bytes().count(10)) print(text.bytes().length)'
assert.ok(streamable(compile(sample+counters)))
assert.ok(!streamable(compile(sample+'print(text.length+1)')))
assert.ok(!streamable(compile(sample+'print(text)')))
function build(program,native){
  writeFileSync(src,program)
  execFileSync('./tavi',['build',src,'--out',tmp,...(native?['--native']:[])])
  return input=>execFileSync(tmp+'/app',[],{input,encoding:'utf8'}).trim().split('\n').map(Number)
}
for(const native of [false,true]){
  const run=build(sample+counters,native)
  const texts=['','a'.repeat(240000),'x'.repeat(65535)+'😀xyz\n\t x','山 '.repeat(50000)]
  for(const n of [31,32,63,64,65,127,128,255,256,257,16319,16320,65535,65536,65537,131072]){
    texts.push(('hello\r\n\t\v🌱\f  a東京 \n').repeat(n).slice(0,n).replace(/[\uD800-\uDBFF]$/u,'x'))
    texts.push('a'.repeat(n)+'  tail')
  }
  for(const text of texts){
    const expected=[text.split(/[ \t-\r]+/).filter(Boolean).length,[...text].length,text.split('\n').length-1,Buffer.byteLength(text)]
    assert.deepEqual(run(Buffer.from(text)),expected)
  }
  const bytes=Buffer.from(Array.from({length:300111},(_,i)=>i%256))
  const binary=build('const b = await readBytes() print(b.count(0)) print(b.count(127)) print(b.count(255)) print(b.count(0))',native)
  assert.deepEqual(binary(bytes),[0,127,255,0].map(b=>bytes.filter(v=>v===b).length))
  const arithmetic=build(sample+'print(text.length+text.words()) print(text.words()*2)',native)
  assert.deepEqual(arithmetic(Buffer.from('x'.repeat(65538))),[65539,2])
}
console.log('PASS • streamed and fused reductions, UTF-8, byte values, tails and cross-chunk words')
