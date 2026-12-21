import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'
import {minify,rules} from './house-css.mjs'

const house=modules.find(m=>m.name==='css-tavi')
const looks=Object.keys(house.looks)
assert.equal(looks.length,27)
assert.deepEqual(Object.values(house.categories).flat().sort(),[...looks].sort())
assert.deepEqual(house.exports,['look','theme','corners','inputMode'])

// The sheet is self-contained plain ASCII: no import, no URL to fetch, no closing tag.
const all=house.styles.base+house.styles.looks.map(part=>part[1]).join('')
assert.ok(!/[^\x00-\x7f]/.test(all))
assert.ok(!/@import|<\/|url\((?!"data:)/.test(all))
assert.ok(rules(house.styles.base).length>8)
for(const [names,css] of house.styles.looks){
  rules(css)
  for(const name of names?names.split(' '):[])assert.ok(looks.includes(name),name)
}
assert.equal(minify('a , b { color : red ; }\n/* note */ c::before { content: "a  /* b */ \u25b2" } /* end */'),'a , b{color :red;}c::before{content:"a  /* b */ \\25b2 "}')
assert.deepEqual(rules('@layer a,b;x{y:1}@media (min-width:1px){z{w:"}"}}'),[['@layer a,b'],['x','y:1'],['@media (min-width:1px)','z{w:"}"}']])

const page=source=>compile('import { main, div, h1, form, input, html, head, body, title } from "ui"\nimport { look, theme, corners, inputMode } from "css"\n'+source).ui.page
const sheet=html=>html.slice(html.indexOf('<style>')+7,html.indexOf('</style>'))
// Importing is enough for the plain house style. No look rules ride along.
const plain=page('div("Hi")')
assert.ok(plain.startsWith('<!doctype html><html lang="en"><head><meta charset="utf-8">'))
assert.ok(sheet(plain).startsWith('/* @profullstack/css 0.6.3, @profullstack/modern-css 0.2.0, MIT */@layer pf.tokens,'))
assert.ok(!sheet(plain).includes('data-look')&&!sheet(plain).includes('tavi-page'))
assert.ok(sheet(plain).includes('.subgrid-card{')&&sheet(plain).includes('.scroller'))
assert.ok(plain.endsWith('<body><main class="container section stack"><div>Hi</div></main></body></html>'))
// Each look carries its own rules and none that only another look uses.
for(const name of looks){
  const html=page('look("'+name+'")\ndiv("Hi")')
  assert.ok(html.includes('<html lang="en" data-look="'+name+'">'),name)
  const css=sheet(html),named=new Set([...css.matchAll(/\[data-look="([a-z0-9-]+)"\]/g)].map(m=>m[1]))
  assert.ok(css.includes(':root[data-look="'+name+'"]{'),name)
  for(const other of named)if(other!==name)
    assert.ok(house.styles.looks.some(([names])=>names.split(' ').includes(name)&&names.split(' ').includes(other)),name+' carries '+other)
  assert.ok(css.length<house.styles.base.length+4096,name)
}
assert.ok(page('look("bento")\ntheme("dark")\ncorners("squircle")\ninputMode("tv")\ndiv()').includes('<html lang="en" data-look="bento" data-theme="dark" data-input="tv">'))
assert.ok(sheet(page('corners("bevel")\ndiv()')).includes(':root{--pf-corner-shape:bevel}'))
assert.ok(page('theme("auto")\ndiv()').startsWith('<!doctype html><html lang="en"><head>'))
// A program that brings its own main or its own document keeps it.
assert.ok(page('look("swiss")\nmain({class:"container"},h1("Hi"))').endsWith('<body><main class="container"><h1>Hi</h1></main></body></html>'))
const own=page('look("swiss")\ntheme("light")\nhtml({lang:"fr","data-theme":"dark"},head(title("T")),body(div("Hi")))')
assert.ok(own.startsWith('<!doctype html><html lang="fr" data-theme="dark" data-look="swiss"><head><style>/* @profullstack/css'))
assert.ok(own.endsWith('</style><title>T</title></head><body><div>Hi</div></body></html>'))
assert.ok(page('html(body(div("Hi")))').startsWith('<!doctype html><html><head><style>/* @profullstack/css'))
// The npm names are aliases. Without the import nothing changes.
for(const name of ['css','@profullstack/css','@profullstack/modern-css'])
  assert.equal(compile('import { div } from "ui"\nimport { look } from "'+name+'"\nlook("glass")\ndiv()').ui.css.look,'glass')
assert.ok(compile('import { div } from "ui"\ndiv()').ui.page.includes('<main class="tavi-page">'))
for(const [source,message] of [['look("nope")\ndiv()',/Unknown look nope\. Use neon, /],['theme("blue")\ndiv()',/Use auto, light, dark/],
  ['corners("x")\ndiv()',/Use round, squircle, bevel, scoop, notch/],['inputMode("phone")\ndiv()',/Use tv/],
  ['look("bento")\nlook("swiss")\ndiv()',/Only one look/],['look("bento")',/styles HTML elements/],['look(bento)\ndiv()',/./]])
  assert.throws(()=>page(source),message)
assert.throws(()=>compile('import { look } from "css"\nlook("bento")\nprint(1)'),/styles HTML elements/)
assert.equal(compile(house.example).ui.css.look,'bento')

const root=mkdtempSync(join(tmpdir(),'tavi-css-'))
const tavi=(...args)=>execFileSync(resolve('tavi'),args,{cwd:root,encoding:'utf8',stdio:'pipe'})
try{
  writeFileSync(join(root,'tavi.json'),'{}\n')
  tavi('install','@profullstack/css')
  assert.deepEqual(JSON.parse(readFileSync(join(root,'tavi.json'),'utf8')).dependencies,{'css-tavi':house.version})
  tavi('install','@profullstack/modern-css','ui')
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(root,'tavi.json'),'utf8')).dependencies),['css-tavi','ui'])
  assert.match(tavi('search','looks'),/^css-tavi@/)
  assert.match(tavi('info','css'),/High converting: clarity, split, midnight, urgency\n/)
  writeFileSync(join(root,'page.tavi'),house.example)
  assert.equal(tavi('run','page.tavi'),compile(house.example).ui.page)
  tavi('web','page.tavi')
  assert.equal(JSON.parse(readFileSync(join(root,'out/web/app.json'),'utf8')).ui.page,compile(house.example).ui.page)
  // The same program as a TypeScript device entry.
  writeFileSync(join(root,'page.ts'),'import { main, h1 } from "tavi:ui"\nimport { look } from "tavi:css"\nlook("terminal")\nmain({class: "container"}, h1("Hi"))\n')
  assert.ok(tavi('run','page.ts').includes('<html lang="en" data-look="terminal">'))
}finally{rmSync(root,{recursive:true,force:true})}
console.log('PASS • house CSS: '+looks.length+' looks, themes, corners, TV mode, own documents, npm aliases, CLI, web and TypeScript entries')
