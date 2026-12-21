// Compare what a browser parses. The rules in the sheet Tavi inlines for a look must equal,
// in order, the rules in the vendored @profullstack/css and modern-css files that apply to
// that look. Needs headless Chrome: node scripts/css-browser-check.mjs [chrome binary]
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {compile} from '../src/compiler.mjs'
import {modules} from '../src/modules.mjs'

const browser=process.argv[2]||process.env.CHROME||'google-chrome'
const dir=mkdtempSync(join(tmpdir(),'tavi-css-'))
// Runs in the page. Flattens imports and nested conditions into "context || rule" lines.
function collect(){
  const out=[]
  const walk=(rules,context)=>{
    for(const rule of rules){
      if(rule instanceof CSSImportRule){walk(rule.styleSheet.cssRules,context);continue}
      if(rule instanceof CSSLayerStatementRule){out.push(context+' || @layer '+rule.nameList.join(','));continue}
      const condition=rule instanceof CSSLayerBlockRule?'@layer '+rule.name:rule instanceof CSSMediaRule?'@media '+rule.conditionText:
        rule instanceof CSSSupportsRule?'@supports '+rule.conditionText:rule instanceof CSSContainerRule?'@container '+rule.conditionText:null
      if(condition===null)out.push(context+' || '+rule.cssText)
      else walk(rule.cssRules,context+' > '+condition)
    }
  }
  for(const sheet of document.styleSheets)walk(sheet.cssRules,'')
  const pre=document.createElement('pre')
  pre.id='dump'
  pre.textContent=JSON.stringify(out)
  document.body.append(pre)
}
function parsed(name,head){
  const file=join(dir,name+'.html')
  writeFileSync(file,'<!doctype html><html><head><meta charset="utf-8">'+head+'</head><body><script>addEventListener("load",'+collect+')</'+'script></body></html>')
  const dom=execFileSync(browser,['--headless=new','--no-sandbox','--disable-gpu','--allow-file-access-from-files','--virtual-time-budget=2000','--dump-dom','file://'+file],
    {encoding:'utf8',maxBuffer:1<<28,stdio:['ignore','pipe','ignore']})
  const dump=/<pre id="dump">([\s\S]*?)<\/pre>/.exec(dom)
  if(!dump)throw Error('The browser returned no rules for '+name)
  // Whitespace inside a custom property or a condition is kept verbatim by the browser. It carries no meaning.
  return JSON.parse(dump[1].replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'))
    .map(rule=>rule.replace(/\s+/g,' ').replace(/([(:]) /g,'$1').replace(/ \)/g,')'))
}
function selectors(text){
  const out=[]
  let depth=0,start=0
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='"'){i++;while(text[i]!=='"'){if(text[i]==='\\')i++;i++}}
    else if('(['.includes(c))depth++
    else if(')]'.includes(c))depth--
    else if(c===','&&!depth){out.push(text.slice(start,i));start=i+1}
  }
  out.push(text.slice(start))
  return out
}
let failed=0
try{
  const link=file=>'<link rel="stylesheet" href="file://'+resolve('src/vendor',file)+'">'
  const original=parsed('original',link('css/profullstack.css')+link('modern-css/modern.css')+link('css/looks.css'))
  // looks.css repeats the layer order. The inlined sheet states it once.
  const order=original.findIndex(rule=>rule.startsWith(' || @layer pf.tokens'))
  const repeat=original.findIndex((rule,i)=>i>order&&rule===original[order])
  if(order<0||repeat<0)throw Error('The vendored files no longer state the layer order twice')
  original.splice(repeat,1)
  const house=modules.find(m=>m.name==='css-tavi'),used=new Set()
  for(const look of ['',...Object.keys(house.looks)]){
    const want=original.filter(rule=>{
      const at=rule.indexOf(' || '),text=rule.slice(at+4)
      if(!rule.slice(0,at).includes('@layer pf.looks'))return true
      if(!look)return false
      if(text.startsWith('@'))return true
      return selectors(text.slice(0,text.indexOf('{'))).some(part=>{
        const named=[...part.matchAll(/\[data-look="([a-z0-9-]+)"\]/g)].map(m=>m[1])
        return !named.length||named.includes(look)
      })
    })
    want.forEach(rule=>used.add(rule))
    const page=compile('import { div } from "ui"\nimport { look } from "css"\n'+(look?'look("'+look+'")\n':'')+'div("x")').ui.page
    const sheet=page.slice(page.indexOf('<style>')+7,page.indexOf('</style>'))
    const got=parsed(look||'base','<style>'+sheet+'</style>').filter(rule=>!rule.includes('pre[data-tavi-result]'))
    let differ=got.length===want.length?0:1
    for(let i=0;i<Math.max(got.length,want.length);i++)if(got[i]!==want[i]&&differ++<3)console.log('  rule '+i+'\n    original '+String(want[i]).slice(0,240)+'\n    inlined  '+String(got[i]).slice(0,240))
    console.log((look||'base').padEnd(11)+String(got.length).padStart(4)+' rules  '+String(sheet.length).padStart(6)+' bytes  '+(differ?differ+' differ':'identical'))
    failed+=differ
  }
  const unused=original.filter(rule=>!used.has(rule))
  unused.slice(0,5).forEach(rule=>console.log('  in no look: '+rule.slice(0,200)))
  failed+=unused.length
  console.log(failed?'FAIL':'PASS • '+original.length+' rules, base sheet and '+Object.keys(house.looks).length+' looks match the vendored files')
}finally{rmSync(dir,{recursive:true,force:true})}
process.exitCode=failed?1:0
