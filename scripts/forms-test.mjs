import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'

const ui=modules.find(m=>m.name==='ui')
assert.equal(ui.elements.length,115)
assert.equal(new Set(ui.elements).size,115)
assert.equal(new Set(ui.inputTypes).size,22)
for(const tag of ui.elements){
  const {body}=compile('import { '+tag+' } from "ui" '+tag+'()').ui
  assert.ok(body.startsWith('<'+tag+'>'),tag)
}
for(const type of ui.inputTypes){
  const src='import { input } from "ui" input({type:"'+type+'", name:"a",required:true,disabled:false})'
  assert.equal(compile(src).ui.body,'<input type="'+type+'" name="a" required>')
}
const withUI=s=>'import { label, input, form, button } from "ui"\n'+s
assert.equal(compile(withUI('label({"data-a":"\\"&"},"<b>",input({min:-1}))')).ui.body,
  '<label data-a="&quot;&amp;">&lt;b&gt;<input min="-1"></label>')
for(const source of ['input("no")','form(img())','label({"a b":"c"})','label({id:1,ID:2})','form() print(1)','button({x:foo})','form('.repeat(65)+')'.repeat(65)])assert.throws(()=>compile(withUI(source)),Error)
assert.throws(()=>compile(ui.form,{ui:'0.1.0'}),/install ui/)
assert.ok(compile(ui.example,{ui:'0.1.0'}).input)
const root=mkdtempSync(join(tmpdir(),'tavi-forms-'))
const read=n=>readFileSync(join(root,n),'utf8')
const run=(prog,...args)=>execFileSync(prog,args,{cwd:root,encoding:'utf8',stdio:'pipe'})
const tavi=(...args)=>run(resolve('tavi'),...args)
try{
  tavi('new','form','signup')
  const path='signup/packages/shared/main.tavi'
  assert.equal(read(path),ui.form)
  const page=compile(ui.form).ui.page
  assert.equal(tavi('run',path),page)
  tavi('web',path)
  assert.equal(JSON.parse(read('out/web/app.json')).ui.page,page)
  run('sh','signup/apps/cli/build.sh')
  assert.equal(run('./signup/apps/cli/draft'),page)
  const android=read('signup/apps/android/app/src/main/java/world/pit/tavi/Fields.java')
  assert.equal(Buffer.from(android.match(/String\[\] page = \{(.*?)\}/)[1].replaceAll(/[" ,]/g,''),'base64').toString(),page)
  const old=read('signup/apps/pwa/sw.js')
  writeFileSync(join(root,path),ui.form.replace('Workshop signup','Sign up now'))
  tavi('sync','signup')
  assert.notEqual(old,read('signup/apps/pwa/sw.js'))
  assert.match(read('signup/apps/pwa/app.json'),/Sign up now/)
  assert.match(read('signup/apps/ios/App.swift'),/WKWebView/)
  assert.match(read('signup/apps/desktop/app.c'),/webkit_web_view_load_html/)
}finally{rmSync(root,{recursive:true,force:true})}
console.log('PASS • HTML elements, input types, escaping, diagnostics, form starter, native HTML and PWA sync')
assert.ok(compile('import { form, input } from "ui"\nform(input({name: "a"}))').ui.page.includes('@media (pointer:coarse){input,select,textarea{font-size:max(16px,1em)}}'),'touch screens get 16px fields')
