// The shells around an HTML screen: the files each target gets, and the script that saves files on Android.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import vm from 'node:vm'

const root=mkdtempSync(join(tmpdir(),'tavi-webview-'))
try{
  const run=(...args)=>execFileSync(resolve('tavi'),args,{cwd:root,encoding:'utf8',stdio:'pipe'})
  run('new','form','kit')
  run('new','watch','wrist')
  const read=path=>readFileSync(join(root,path),'utf8')
  const android='kit/apps/android/app/src/main/'
  assert.match(read(android+'AndroidManifest.xml'),/uses-permission android:name="android\.permission\.INTERNET"/)
  assert.doesNotMatch(read('wrist/apps/watch/wear/app/src/main/AndroidManifest.xml'),/INTERNET/)
  assert.match(read(android+'java/world/pit/tavi/MainActivity.java'),/Fields\.page[^]*new PageHost\(this\)/)
  const host=read(android+'java/world/pit/tavi/PageHost.java')
  for(const part of ['onShowFileChooser','ACTION_CREATE_DOCUMENT','createWebMessageChannel','setAllowFileAccess(false)','replace("__TOKEN__",token)'])assert.ok(host.includes(part),part)
  // An object added to the page would be there for every frame and every site.
  assert.doesNotMatch(host,/addJavascriptInterface/)
  assert.ok(existsSync(join(root,android+'assets/save.js')))
  for(const path of ['gnome/app.c','xfce/app.c','desktop/app.c'])for(const part of ['PAGE_ORIGIN "https://app.tavi.invalid"','"decide-policy"','"create"','"download-started"','file_name(suggested)'])assert.ok(read('kit/apps/'+path).includes(part),path+' '+part)
  for(const part of ['tavi://app/','downloadRequested','newWindowRequested','acceptNavigationRequest','fileName(download->suggestedFileName())'])assert.ok(read('kit/apps/kde/app.cpp').includes(part),part)
  for(const path of ['ios','desktop/macos'])for(const part of ['https://app.tavi.invalid/','WKDownloadDelegate','runOpenPanelWith','forExporting','NSSavePanel','fileName(suggestedFilename)'])assert.ok(read('kit/apps/'+path+'/App.swift').includes(part),path+' '+part)
}finally{rmSync(root,{recursive:true,force:true})}

// save.js in a page made of the few browser parts it uses. The other end of the port plays PageHost.
const source=readFileSync('templates/android/app/src/main/assets/save.js','utf8')
assert.equal(source.split('__TOKEN__').length,2)
class HTMLElement extends EventTarget{
  isConnected=false
  click(){this.dispatchEvent(new Event('click',{cancelable:true}))}
}
class HTMLAnchorElement extends HTMLElement{
  localName='a'
  href='';download=''
  hasAttribute(name){return name==='download'}
}
class FileReader{
  readAsDataURL(blob){blob.arrayBuffer().then(b=>{this.result='data:x;base64,'+Buffer.from(b).toString('base64');this.onload()})}
}
class PageURL extends URL{}
PageURL.createObjectURL=()=>'blob:'+Math.random()
PageURL.revokeObjectURL=()=>{}
const page=new EventTarget()
const context={URL:PageURL,Blob,HTMLElement,HTMLAnchorElement,EventTarget,FileReader,console,WeakSet,Map,JSON,Promise,
  fetch:()=>{throw Error('the blob should be known')},addEventListener:page.addEventListener.bind(page),removeEventListener:page.removeEventListener.bind(page)}
vm.runInNewContext(source.replace('__TOKEN__','secret'),context)
const connect=(data,post)=>{
  const port={postMessage:post}
  page.dispatchEvent(Object.assign(new Event('message'),{data,ports:[port]}))
  return port
}
const bytes=Buffer.alloc(2.5*1024*1024)
for(let i=0;i<bytes.length;i++)bytes[i]=i*7+(i>>9)
const save=(name,blob,setup)=>{
  const link=new HTMLAnchorElement()
  setup?.(link)
  link.href=PageURL.createObjectURL(blob)
  link.download=name
  link.click()
  PageURL.revokeObjectURL(link.href)
}
save('early.bin',new Blob([bytes],{type:'application/pdf'}))
connect('guess',()=>assert.fail('a port without the token was used'))
const saved=[]
await new Promise((done,fail)=>{
  let at=0,file
  const parts=[]
  const port=connect('secret',message=>{
    if(message[0]==='{'){
      file=JSON.parse(message)
      setImmediate(()=>port.onmessage({data:JSON.stringify({id:file.save,at})}))
      return
    }
    const [id,data]=message.split(' '),part=Buffer.from(data,'base64')
    assert.equal(+id,file.save)
    assert.ok(part.length&&part.length<=1<<20)
    parts.push(part);at+=part.length
    if(at<file.size)setImmediate(()=>port.onmessage({data:JSON.stringify({id:file.save,at})}))
    else{port.onmessage({data:JSON.stringify({id:file.save,at:-1})});saved.push(file,Buffer.concat(parts));done()}
  })
  setTimeout(()=>fail(Error('nothing was saved')),10000).unref()
})
assert.equal(saved[0].name,'early.bin')
assert.equal(saved[0].type,'application/pdf')
assert.ok(saved[1].equals(bytes))
// A page that cancels the click keeps its file.
let count=0
{
  const context2={...context,URL:class extends PageURL{}}
  const other=new EventTarget()
  Object.assign(context2,{addEventListener:other.addEventListener.bind(other),removeEventListener:other.removeEventListener.bind(other)})
  vm.runInNewContext(source.replace('__TOKEN__','t'),context2)
  other.dispatchEvent(Object.assign(new Event('message'),{data:'t',ports:[{postMessage:()=>count++}]}))
  save('no.bin',new Blob(['x']),link=>link.addEventListener('click',e=>e.preventDefault()))
  await new Promise(r=>setTimeout(r,50))
  assert.equal(count,0)
}
console.log('PASS • web view shells: page origin, file picker, saved files, links and Android permissions')
