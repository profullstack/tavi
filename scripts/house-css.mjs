// Turn the vendored @profullstack/css and @profullstack/modern-css sources into
// the strings the compiler inlines in a page: one base sheet and the looks cut
// into chunks, so a page carries only the look it names.
import {readFileSync} from 'node:fs'

// Copy strings, drop comments, and squeeze whitespace where CSS ignores it.
export function minify(css){
  let out='',i=0
  const n=css.length
  while(i<n){
    const c=css[i]
    if(/\s/.test(c)||c==='/'&&css[i+1]==='*'){
      // A run of whitespace and comments is one separator, or none next to a brace, semicolon or colon.
      for(;;){
        if(/\s/.test(css[i]??''))i++
        else if(css[i]==='/'&&css[i+1]==='*'){
          const end=css.indexOf('*/',i+2)
          if(end<0)throw Error('Unclosed comment')
          i=end+2
        }else break
      }
      if(out&&!/[\s{};:]$/.test(out)&&i<n&&!'{};'.includes(css[i]))out+=' '
    }else if(c==='"'||c==="'"){
      let j=i+1
      while(j<n&&css[j]!==c){if(css[j]==='\\')j++;j++}
      if(j>=n)throw Error('Unclosed string')
      out+=css.slice(i,j+1)
      i=j+1
    }else{
      if('{};'.includes(c))out=out.replace(/ $/,'')
      out+=c
      i++
    }
  }
  // Escape everything outside ASCII, so the sheet reads the same in a document with no charset.
  return out.trim().replace(/[^\x00-\x7f]/gu,c=>'\\'+c.codePointAt(0).toString(16)+' ')
}

// Split minified CSS into its top-level rules: [prelude, body] for a block,
// [statement] for an at-rule that ends in a semicolon.
export function rules(css){
  const list=[]
  let i=0,start=0,depth=0,open=-1
  const n=css.length
  while(i<n){
    const c=css[i]
    if(c==='"'||c==="'"){
      i++
      while(css[i]!==c){if(css[i]==='\\')i++;i++}
    }else if(c==='{'){
      if(depth++===0)open=i
    }else if(c==='}'){
      if(--depth<0)throw Error('Unbalanced braces')
      if(depth===0){
        list.push([css.slice(start,open).trim(),css.slice(open+1,i)])
        start=i+1
      }
    }else if(c===';'&&depth===0){
      list.push([css.slice(start,i).trim()])
      start=i+1
    }
    i++
  }
  if(depth||css.slice(start).trim())throw Error('Unbalanced braces')
  return list
}

// The parts of a selector list, split at commas outside brackets and strings.
function selectors(prelude){
  const parts=[]
  let depth=0,start=0
  for(let i=0;i<prelude.length;i++){
    const c=prelude[i]
    if(c==='"'||c==="'"){i++;while(prelude[i]!==c){if(prelude[i]==='\\')i++;i++}}
    else if('([' .includes(c))depth++
    else if(')]'.includes(c))depth--
    else if(c===','&&!depth){parts.push(prelude.slice(start,i));start=i+1}
  }
  parts.push(prelude.slice(start))
  return parts
}

// Which looks a rule belongs to. '' means every look needs it.
function owners(prelude){
  const names=new Set()
  for(const part of selectors(prelude)){
    const found=[...part.matchAll(/\[data-look=["']?([a-z0-9-]+)["']?\]/g)].map(m=>m[1])
    if(!found.length)return ''
    found.forEach(name=>names.add(name))
  }
  return [...names].sort().join(' ')
}

// Cut the body of a rule list into [looks, css] chunks, in source order.
function chunk(body,out=[]){
  const push=(key,css)=>{
    const last=out.at(-1)
    if(last&&last[0]===key)last[1]+=css
    else out.push([key,css])
  }
  for(const [prelude,inner] of rules(body)){
    if(inner===undefined)push('',prelude+';')
    else if(/^@(media|supports|container|layer)\b/.test(prelude))
      for(const [key,css] of chunk(inner))push(key,prelude+'{'+css+'}')
    else push(prelude.startsWith('@')?'':owners(prelude),prelude+'{'+inner+'}')
  }
  return out
}

export function houseCSS(dir='src/vendor/'){
  const read=file=>minify(readFileSync(dir+file,'utf8'))
  const imports=/@import [^;]+;/g
  const main=read('css/profullstack.css')
  const order=main.match(/^@layer [^;{]+;/)?.[0]
  if(!order)throw Error('profullstack.css no longer starts with its layer order')
  const wanted=[...main.matchAll(imports)].map(m=>/\.\/([\w-]+\.css)/.exec(m[0])?.[1])
  if(wanted.join()!=='tokens.css,widgets.css,platform.css')throw Error('profullstack.css imports changed: '+wanted)
  const modern=read('modern-css/modern.css')
  if(modern.match(imports)?.join()!=='@import "./functions.css";')throw Error('modern.css imports changed')
  const base=order+wanted.map(file=>read('css/'+file)).join('')+main.slice(order.length).replace(imports,'')+
    read('modern-css/functions.css')+modern.replace(imports,'')
  if(base.includes('@import'))throw Error('An @import is left in the base sheet')
  const [first,layer,...rest]=rules(read('css/looks.css'))
  if(first[0]!==order.slice(0,-1)||layer?.[0]!=='@layer pf.looks'||rest.length)throw Error('looks.css changed shape')
  const looks=chunk(layer[1])
  const manifest=JSON.parse(readFileSync(dir+'css/manifest.json','utf8'))
  const names=Object.keys(manifest.looks.values)
  const cut=new Set(looks.flatMap(([key])=>key?key.split(' '):[]))
  const missing=names.filter(name=>!cut.has(name)),extra=[...cut].filter(name=>!names.includes(name))
  if(missing.length||extra.length)throw Error('looks.css and manifest.json disagree: '+[...missing,...extra])
  return {
    styles:{base,looks},
    looks:manifest.looks.values,
    categories:Object.fromEntries(Object.entries(manifest.looks.categories).map(([key,value])=>[key,value.looks??value])),
    themes:['auto','light','dark'],
    corners:manifest.tokens.shape['--pf-corner-shape'],
    inputModes:Object.keys(manifest.inputModes)
  }
}
