import {modules} from './modules.mjs'
// Small recursive-descent parser. The IR holds typed, immutable values.
// No source text is evaluated or spliced into generated identifiers.
function parse(source, pins, library=false, lookup) {
  const tokens = [...source.matchAll(/\s+|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|./g)]
    .filter(([s]) => !/^\s|^\/\//.test(s))
  tokens.push(Object.assign(['<end>'], {index:source.length}))
  const functions = new Map(), statements = []
  let i = 0
  const peek = () => tokens[i][0]
  const take = s => peek() === s && (++i > 0)
  function fail(msg, at=i) {
    const lines = source.slice(0,tokens[at].index).split('\n')
    throw Error(lines.length+':'+(lines.at(-1).length+1)+'  '+msg)
  }
  function need(s) { if (!take(s)) fail('Expected '+s+', found '+peek()) }
  function name() {
    if (!/^[A-Za-z_]\w*$/.test(peek()) || ['const','function','return','await','async','import','from'].includes(peek())) fail('Expected a name')
    return tokens[i++][0]
  }
  function literal() {
    if (!peek().startsWith('"')) fail('Use a double-quoted string')
    let s
    try { s = JSON.parse(peek()) } catch { fail('Invalid string escape') }
    if (s.includes('\0') || /[\ud800-\udfff]/u.test(s)) fail('Invalid character in string')
    i++
    return s
  }
  function annotation() {
    if (!take(':')) return null
    if (!['string','bytes','number'].includes(peek())) fail('Expected string, bytes or number')
    return name()
  }
  function list(item) {
    const items = []
    if (!take(')')) {
      do { items.push(item()) } while (take(','))
      need(')')
    }
    return items
  }
  const precedence = new Map([['+',1],['-',1],['*',2],['/',2]])
  function expr(min=0) {
    const at = i
    let node
    if (take('(')) { node = expr(); need(')') }
    else if (take('-')) node = {at,op:'-',args:[{at,op:'num',v:0},expr(3)]}
    else if (/^\d/.test(peek())) {
      const v=Number(tokens[i++][0])
      if (!Number.isFinite(v)) fail('Number too large',at)
      node={at,op:'num',v}
    } else {
      const key = name()
      node = take('(') ? {at,op:'call',key,args:list(()=>expr())} : {at,op:'ref',key}
    }
    while (take('.')) {
      const pos=i, key=name()
      let value
      if (key!=='length') {
        need('(')
        if (key==='count') {
          if (peek().startsWith('"')) {
            const bytes=new TextEncoder().encode(literal())
            if (bytes.length!==1) fail('count needs exactly one UTF-8 byte',pos)
            value=bytes[0]
          } else {
            if (!/^\d+$/.test(peek()) || Number(peek())>255) fail('Use a byte from 0 to 255')
            value=Number(tokens[i++][0])
          }
        }
        need(')')
      }
      node={at:pos,op:'method',key,base:node,value}
    }
    while ((precedence.get(peek())??-1)>=min) {
      const pos=i, op=tokens[i++][0]
      node={at:pos,op,args:[node,expr(precedence.get(op)+1)]}
    }
    return node
  }
  const ui={}
  function binding() {
    const at=i,key=name(),type=annotation()
    need('=')
    let node
    if (take('await')) {
      const key=name()
      if(key==='textInput'&&functions.get(key)?.package!=='ui')fail('Import textInput from "ui" first',at)
      if(key==='readArgs' && functions.get(key)?.package!=='cli')fail('Import readArgs from "cli" first',at)
      if(!['readText','readBytes','readArgs','textInput'].includes(key))fail('Await readText(), readBytes() or readArgs()',at)
      need('(')
      const prompt=key!=='readBytes'&&peek().startsWith('"')?literal():null
      need(')')
      if(key==='textInput')ui.input=prompt||'Input'
      node={at,op:'input',prompt,cli:key==='readArgs'||key==='textInput',type:key==='readBytes'?'bytes':'string'}
    } else node=expr()
    take(';')
    return {at,key,type,node}
  }
  while (peek()!=='<end>') {
    const at=i
    if (!library && take('import')) {
      need('{')
      const names=[name()]
      while (take(',')) names.push(name())
      need('}'); need('from')
      const requested=literal()
      const spec=requested==='@profullstack/x402-gateway'?'x402-gateway':requested==='@profullstack/hqtui'?'hqtui':requested
      const pkg=modules.find(m=>m.name===spec)??lookup?.(spec)
      if(!pkg) fail('Unknown package '+spec+'. Run tavi search to list packages.',at)
      if(pkg.version && Object.hasOwn(pins,spec) && pins[spec]!==pkg.version)
        fail(spec+' is pinned to '+pins[spec]+', bundled version is '+pkg.version,at)
      const exports=parse(pkg.source,{},true).functions
      for(const name of pkg.builtins??[])exports.set(name,{builtin:true})
      for(const key of names){
        if(!exports.has(key)) fail(spec+' exports '+pkg.exports.join(', '),at)
        if(functions.has(key)) fail('Duplicate function '+key,at)
        functions.set(key,{...exports.get(key),imported:true,package:spec})
      }
    } else if (take('function')) {
      const key=name()
      if (functions.has(key)) fail('Duplicate function '+key,at)
      need('(')
      const params=list(()=>({key:name(),type:annotation()}))
      if (new Set(params.map(p=>p.key)).size!==params.length) fail('Duplicate parameter',at)
      const type=annotation()
      need('{'); need('return')
      const node=expr()
      take(';'); need('}')
      functions.set(key,{params,type,node})
    } else if (library) fail('Packages may only declare functions')
    else if (take('const')) statements.push(binding())
    else if(functions.get(peek())?.package==='ui' && functions.get(peek()).builtin){
      const kind=tokens[i++][0]
      if(kind==='textInput')fail('Use const text = await textInput("Label")',at)
      need('(')
      const label=literal()
      if(!label.trim())fail('Use a nonempty label',at)
      if(kind==='metric'||kind==='progressBar'){
        need(',')
        let node=expr()
        if(kind==='progressBar'){
          need(',')
          const max=expr()
          if(max.op!=='num'||max.v<=0)fail('Use a positive number literal for the maximum',at)
          node={at,op:'*',args:[{at,op:'/',args:[node,max]},{at,op:'num',v:100}]}
        }
        statements.push({at,label,node,bar:kind==='progressBar'})
      }else{
        if(Object.hasOwn(ui,kind))fail('Only one '+kind+' is supported per screen',at)
        ui[kind]=label
        if(kind==='sampleButton'){need(',');ui.sample=literal()}
        if(kind==='screen'&&take(','))ui.subtitle=literal()
      }
      need(')')
    }
    else if (take('tool')) {
      if(functions.get('tool')?.package!=='mcp')fail('Import tool from "mcp" first',at)
      need('(')
      const label=literal()
      if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(label))fail('Invalid MCP tool name',at)
      if(statements.some(s=>s.tool&&s.label===label))fail('Duplicate MCP tool '+label,at)
      need(',')
      const description=literal()
      if(!description.trim())fail('Describe what the tool does',at)
      need(',')
      statements.push({at,label,description,tool:true,node:expr()})
      need(')')
    }
    else if (take('print')) {
      need('(')
      const label=peek().startsWith('"') ? literal() : ''
      if (label) need(',')
      statements.push({at,label,node:expr()})
      need(')')
    } else fail('Start with import, function, const or print')
    take(';')
  }
  return {functions,statements,fail,ui}
}

export function inspectModule(source) {
  const {functions}=parse(source,{},true)
  if(!functions.size) throw Error('A package must export at least one function')
  for(const f of functions.values()){
    const walk=n=>{
      if(n.op==='call')throw Error('Package functions must be self-contained')
      if(n.op==='ref'&&!f.params.some(p=>p.key===n.key))throw Error('Unknown parameter '+n.key)
      if(n.base)walk(n.base)
      n.args?.forEach(walk)
    }
    walk(f.node)
  }
  return [...functions.keys()]
}

export function compile(source,pins={},lookup,allowStats=false) {
  const {functions,statements,fail,ui}=parse(source,pins,false,lookup)
  const code=[], outputs=[], globals=new Map(), active=new Set()
  let input=null,prompt=null,inputName=null,cli=false
  function add(op,args=[],v=0,type='number') {
    if (code.length>=4096) fail('Program too large')
    const r={id:code.length,op,args,v,type}
    code.push(r)
    return r
  }
  function check(value,type,at) {
    if(type && value.type!==type) fail('Expected '+type+', found '+value.type,at)
    return value
  }
  let stats=false
  let steps=0
  function lower(n,env,origin) {
    if(++steps>16384) fail('Too many expanded expressions',origin??n.at)
    const {op,key}=n
    const at=origin??n.at
    if (op==='input') {
      if (input) fail('Read input once and reuse the value',at)
      input=n.type
      prompt=n.prompt
      cli=n.cli
      return add('input',[],0,input)
    }
    if (op==='ref') return env.get(key)??fail('Unknown name '+key,at)
    if (op==='num') return add('num',[],n.v)
    if (op==='method') {
      const base=lower(n.base,env,origin)
      if (key==='length' && base.type!=='number') return add(base.type==='bytes'?'size':'chars',[base])
      if (key==='bytes') return add('bytes',[check(base,'string',at)],0,'bytes')
      if (key==='words') return add('words',[check(base,'string',at)])
      if (key==='count') return add('count',[check(base,'bytes',at)],n.value)
      fail('Unknown property '+key+' on '+base.type,at)
    }
    const args=n.args.map(a=>lower(a,env,origin))
    if (op==='call') {
      const f=functions.get(key)
      if(f?.builtin&&f.package==='hqtui'){
        if(!allowStats)fail('Machine statistics require tavi run or tavi build on Linux or macOS',at)
        if(args.length)fail(key+' takes no arguments',at)
        stats=true
        return add('stat',[],key)
      }
      if(f?.builtin)fail(key==='readArgs'||key==='textInput'?'Use await '+key+'() in a const binding':'Use '+key+' as a top-level statement',at)
      if (!f) fail('Unknown function '+key,at)
      if (active.has(key)) fail('Recursive calls are not supported yet',at)
      if (f.params.length!==args.length) fail(key+' expects '+f.params.length+' arguments',at)
      const local=new Map(f.params.map((p,j)=>[p.key,check(args[j],p.type,at)]))
      active.add(key)
      const r=check(lower(f.node,local,f.imported?at:origin),f.type,at)
      active.delete(key)
      return r
    }
    args.forEach(a=>check(a,'number',at))
    return add(op,args)
  }
  for (const s of statements) {
    const r=lower(s.node,globals)
    if ('label' in s) {
      if(r.type==='bytes')fail('Print a number or text. For bytes, try .length',s.at)
      const fn=s.node.op==='call'&&functions.get(s.node.key)
      const widget=s.bar?'bar':fn?.package==='hqtui'&&!fn.builtin?s.node.key:null
      outputs.push({label:s.label,ref:r,widget,tool:s.tool,description:s.description})
    }
    else {
      if (globals.has(s.key)) fail('Duplicate const '+s.key,s.at)
      if(s.node.op==='input')inputName=s.key
      globals.set(s.key,check(r,s.type,s.at))
    }
  }
  if (!outputs.length && !input) fail('Add a print statement')
  if (outputs.length>64) fail('Use up to 64 print statements')
  if((ui.sampleButton||ui.clearButton)&&!ui.input)fail('Buttons need a textInput binding')
  if(stats&&(input||outputs.some(o=>o.tool)))fail('Machine dashboards cannot also read input or serve MCP tools')
  return {code,input,outputs,prompt,inputName,cli,ui,stats}
}
