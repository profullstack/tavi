import assert from 'node:assert/strict'
import {modules} from '../src/modules.mjs'
import {compile} from '../src/compiler.mjs'

const m=modules.find(m=>m.name==='cross-promo-tavi')
assert.deepEqual(m.exports,['promo'])
assert.ok(m.audiences.includes('developers')&&m.audiences.includes('makers'))
const body=source=>compile('import { main, h1 } from "ui"\nimport { promo } from "cross-promo-tavi"\n'+source).ui.body
const block=body('main(h1("Hi"))\npromo({site: "https://example.com", audience: "developers", limit: 2})')
// The block follows the element before it, holds as many links as asked, and labels them for the web.
assert.match(block,/^<main><h1>Hi<\/h1><\/main><aside class="tavi-promo" aria-label="[^"]+"><div /)
assert.equal(block.match(/<li /g).length,2)
assert.ok(block.includes('utm_source=example.com')&&block.includes('utm_medium=web')&&!block.includes('utm_medium=email'))
// A site is never shown its own link, and the same site always gets the same picks.
assert.ok(!body('main()\npromo({site: "https://pwamart.com", limit: 8})').includes('href="https://pwamart.com'))
assert.equal(body('main()\npromo({site: "https://example.com"})'),body('main()\npromo({site: "https://example.com"})'))
assert.ok(body('main()\npromo({site: "https://example.com", title: "More & better"})').includes('More &amp; better'))
// It may be called in the middle of a page, and the npm name is an alias.
assert.match(body('main(h1("A"))\npromo({site: "https://example.com", limit: 1})\nmain(h1("B"))'),/<\/aside><main><h1>B<\/h1><\/main>$/)
assert.ok(compile('import { main } from "ui"\nimport { promo } from "@profullstack/cross-promo"\nmain()\npromo({site: "https://example.com"})').ui.body.includes('tavi-promo'))
for(const [source,message] of [['promo({})',/your own address/],['promo({site: "example"})',/your own address/],['promo({site: "https://example.com", audience: "robots"})',/Unknown audience robots\. Use makers/],
  ['promo({site: "https://example.com", limit: 20})',/limit from 1 to 8/],['promo({site: "https://example.com", color: "red"})',/Unknown promo setting color/],['promo({site: "https://example.com", limit: "3"})',/number for limit/]])
  assert.throws(()=>body('main()\n'+source),message)
assert.ok(compile(m.example).ui.page.includes('tavi-promo'))
console.log('PASS • cross-promo: placement, audience, limit, own site left out, stable picks, web link labels, npm alias')
