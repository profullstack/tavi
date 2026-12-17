import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {compile} from './src/compiler.mjs'
import {wasm} from './src/wasm.mjs'
function build(name) {
  const file='examples/'+name+'.tavi'
  execFileSync('./tavi',['build',file,'--out','out/test'])
  const ir=compile(readFileSync(file,'utf8'))
  const x=new WebAssembly.Instance(new WebAssembly.Module(wasm(ir))).exports
  return (input,expected)=>{
    const bytes=Buffer.from(input)
    if(bytes.length+1024>x.memory.buffer.byteLength)x.memory.grow(Math.ceil(bytes.length/65536))
    new Uint8Array(x.memory.buffer,1024).set(bytes)
    x.evaluate(bytes.length)
    assert.deepEqual(Array.from(new Float64Array(x.memory.buffer,0,expected.length)),expected)
    assert.deepEqual(execFileSync('./out/test/app',[],{input:bytes,encoding:'utf8'}).trim().split('\n').map(s=>Number(s.split(': ').at(-1))),expected)
  }
}
const stats=build('text-stats')
stats('one two\n😀',[3,9,1,12])
stats('',[0,0,0,0])
stats('a\t\r\nb 山',[3,7,1,9])
const count=build('count')
for(const n of [0,1,63,64,65,16319,16320,16321,32640,65537,1000000]){
  count(Buffer.alloc(n,10),[n])
  const data=Buffer.from(Array.from({length:n},(_,i)=>(i*13)&255))
  count(data,[data.filter(x=>x===10).length])
}
build('price')('',[6000])
for(const bad of ['const a = await readText() print(a.count(10))','print(x)','const a: string = 3 print(a)','const a = await readBytes() print(a.count(256))','print(2+)','function f(x){return f(x)} print(f(1))'])assert.throws(()=>compile(bad))
console.log('PASS • native, WebAssembly, boundary inputs, UTF-8, compiler diagnostics')
const messages=['initialize','tools/list','tools/call'].map((method,id)=>JSON.stringify({
  jsonrpc:'2.0',method,id,params:{name:'tavi_run',arguments:{source:'const s = await readText() print(s.length)',input:'a😀'}}
}))
const replies=execFileSync('./tavi',['mcp'],{encoding:'utf8',input:messages.join('\n')+'\n'}).trim().split('\n').map(s=>JSON.parse(s))
assert.equal(replies[2].result.content[0].text,'2')
console.log('PASS • stdio MCP')
