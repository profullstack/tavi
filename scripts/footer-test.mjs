import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'
import {template} from '../src/footer.mjs'

const m=modules.find(m=>m.name==='footer-tavi')
assert.deepEqual(m.exports,['siteFooter'])
assert.equal(template.version,m.upstream['@profullstack/footer'])
const page=source=>compile('import { main, h1, html, head, body, title, footer } from "ui"\nimport { siteFooter } from "footer"\n'+source).ui.page
const basic=page('main(h1("Hi"))\nsiteFooter({site: "https://example.com/blog?x=1", since: 2024, tagline: "MIT licensed"}, {Docs: "/docs", "Road map": "https://example.com/plan"})')
// The footer is last in the body, after the page column, and carries the ring hops for this site.
assert.match(basic,/<\/main><footer class="pfs-footer" data-pfs-footer="[\d.]+">/)
assert.ok(basic.endsWith('</footer></body></html>'))
for(const hop of ['previous','next'])assert.ok(basic.includes('https://rssamplifier.com/ring/profullstack/'+hop+'?from=https%3A%2F%2Fexample.com%2F'),hop)
assert.ok(basic.includes('<a href="/docs">Docs</a>')&&basic.includes('>Road map</a>'))
assert.ok(basic.includes('&copy; 2024–')&&basic.includes('MIT licensed')&&basic.includes('https://pit.world/subscribe'))
assert.ok(basic.indexOf('>Docs</a>')<basic.indexOf('>Terms</a>'))
const bare=page('main(h1("Hi"))\nsiteFooter({site: "https://example.com/", houseLinks: false, subscribe: false})')
assert.ok(!bare.includes('>Terms</a>')&&!bare.includes('<form')&&basic.includes('<form')&&bare.includes('ring/profullstack/next'))
assert.ok(page('main(h1("Hi"))\nsiteFooter({site: "https://example.com/", c0mputeBadge: true})').includes('data-c0mpute-badge'))
// A document the program wrote keeps its shape. The footer goes last in its body.
const own=page('html(head(title("T")),body(main(h1("Hi"))))\nsiteFooter({site: "https://example.com/"})')
assert.ok(own.startsWith('<!doctype html><html><head><title>T</title></head><body><main><h1>Hi</h1></main><footer class="pfs-footer"')&&own.endsWith('</footer></body></html>'))
assert.equal(compile('import { main } from "ui"\nimport { siteFooter } from "@profullstack/footer"\nmain()\nsiteFooter({site: "https://a.example/"})').ui.footer.site,'https://a.example/')
assert.equal(page('main(h1("Hi"))\nsiteFooter({site: "https://example.com/"})'),page('main(h1("Hi"))\nsiteFooter({site: "https://example.com/"})'))
for(const [source,message] of [['main()\nsiteFooter({})',/homepage/],['main()\nsiteFooter({site: "example"})',/homepage/],['main()\nsiteFooter({site: "javascript:alert(1)"})',/homepage/],
  ['main()\nsiteFooter({site: "https://example.com/", color: "red"})',/Unknown footer setting color/],['main()\nsiteFooter({site: "https://example.com/", since: "2024"})',/number for since/],
  ['main()\nsiteFooter({site: "https://example.com/", since: 24})',/four-digit year/],['main()\nsiteFooter({site: "https://example.com/"}, {Bad: "javascript:alert(1)"})',/web address for the Bad link/],
  ['main()\nsiteFooter({site: "https://example.com/"})\nsiteFooter({site: "https://example.com/"})',/Only one siteFooter/],['siteFooter({site: "https://example.com/"})',/needs an HTML page/]])
  assert.throws(()=>page(source),message)
assert.match(compile(m.example).ui.page,/data-look="swiss"[\s\S]+pfs-footer/)

const root=mkdtempSync(join(tmpdir(),'tavi-footer-'))
const tavi=(...args)=>execFileSync(resolve('tavi'),args,{cwd:root,encoding:'utf8',stdio:'pipe'})
try{
  writeFileSync(join(root,'tavi.json'),'{}\n')
  tavi('install','@profullstack/footer')
  assert.deepEqual(JSON.parse(readFileSync(join(root,'tavi.json'),'utf8')).dependencies,{'footer-tavi':m.version})
  writeFileSync(join(root,'page.tavi'),m.example)
  assert.equal(tavi('run','page.tavi'),compile(m.example).ui.page)
  tavi('web','page.tavi')
  assert.deepEqual(JSON.parse(readFileSync(join(root,'out/web/.well-known/openwebring.json'),'utf8')),
    {openwebring:'0.1',site:{url:'https://example.com/',name:'Page'},made_by:'both',rings:[{ring:'https://rssamplifier.com/ring/profullstack',slug:'example-com'}]})
  writeFileSync(join(root,'plain.tavi'),'import { main } from "ui"\nmain()\n')
  tavi('web','plain.tavi','--out','plain')
  assert.ok(!existsSync(join(root,'plain/web/.well-known')))
}finally{rmSync(root,{recursive:true,force:true})}
console.log('PASS • house footer: ring hops, own links, settings, own documents, npm alias, webring descriptor on web builds')
