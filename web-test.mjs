// Simulate installation and offline requests without a browser or network.
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {strict as assert} from 'node:assert'
const root='out/web/'
const scope='https://test.invalid/app/'
const handlers={},stored=new Map(),self={
  registration:{scope},clients:{claim(){}},skipWaiting(){},
  addEventListener:(name,fn)=>handlers[name]=fn
}
const caches={keys:async()=>[],open:async()=>({
  addAll(urls){for(const url of urls)stored.set(new URL(url,scope).href,readFileSync(root+(url==='./'?'index.html':url)))},
  match(r){return stored.get(r.url)}
})}
runInNewContext(readFileSync(root+'sw.js','utf8'),{self,caches,fetch(){throw Error('Offline')}})
let wait
for(const action of ['install','activate']){
  handlers[action]({waitUntil(p){wait=p}})
  await wait
}
for(const path of ['','view.js','app.json','app.webmanifest','app.wasm','icon192.png','icon512.png']){
  handlers.fetch({request:{url:scope+path,method:'GET'},respondWith(p){wait=p}})
  assert.ok((await wait).length)
}
const app=new WebAssembly.Instance(new WebAssembly.Module(stored.get(scope+'app.wasm'))).exports
const data=Buffer.from('one two\n😀')
new Uint8Array(app.memory.buffer,1024).set(data);app.evaluate(data.length)
assert.deepEqual([...new Float64Array(app.memory.buffer,0,4)],[3,9,1,12])
console.log('PASS • cache install, offline response simulation, exported WebAssembly')
