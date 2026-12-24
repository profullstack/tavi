// tavi check for a full-language program: TypeScript's strict checks, literals against refinement rules,
// and which services each function reaches.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {dirname,join,relative,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tool} from '../js-tools.mjs'
import {modules} from '../modules.mjs'
import {projectModule} from '../packages.mjs'
import {refinements,packageExports} from '../full.mjs'
import {fullPackages} from './packages.mjs'
import {derives} from './derive-types.mjs'
const here=fileURLToPath(new URL('./types/',import.meta.url))
const reserved=new Set(['var','object'])
const page='export interface Element { readonly tag: string }\nexport type Part = Element | string | number | boolean | null | undefined | readonly Part[]\nexport type Attributes = { [name: string]: string | number | boolean | null | undefined | ((event: any) => void) }\n'
const generic={
  map:'<T, R>(xs: readonly T[], f: (x: T, i: number) => R): R[]',filter:'<T>(xs: readonly T[], f: (x: T, i: number) => unknown): T[]',reject:'<T>(xs: readonly T[], f: (x: T, i: number) => unknown): T[]',
  reduce:'<T, R = T>(xs: readonly T[], f: (a: R, x: T, i: number) => R, initial?: R): R',groupBy:'<T>(xs: readonly T[], f: ((x: T) => unknown) | keyof T): Record<string, T[]>',
  countBy:'<T>(xs: readonly T[], f: ((x: T) => unknown) | keyof T): Record<string, number>',keyBy:'<T>(xs: readonly T[], f: ((x: T) => unknown) | keyof T): Record<string, T>',
  chunk:'<T>(xs: readonly T[], size?: number): T[][]',range:'(start: number, end?: number, step?: number): number[]',times:'<R = number>(n: number, f?: (i: number) => R): R[]',
  orderBy:"<T>(xs: readonly T[], f?: ((x: T) => unknown) | keyof T, direction?: 'asc' | 'desc'): T[]",clamp:'(x: number, low: number, high?: number): number',partition:'<T>(xs: readonly T[], f: (x: T) => unknown): [T[], T[]]',
  get:'(x: unknown, path: string | number | readonly (string | number)[], fallback?: any): any',zip:'(...xs: readonly (readonly any[])[]): any[][]'
}
for(const n of ['sum','product','mean','min','max'])generic[n]='(xs: readonly number[]): number'
for(const n of ['sumBy','meanBy'])generic[n]='<T>(xs: readonly T[], f: ((x: T) => number) | keyof T): number'
for(const n of ['minBy','maxBy'])generic[n]='<T>(xs: readonly T[], f: ((x: T) => unknown) | keyof T): T'
for(const n of ['sort','uniq','sortedUniq','reverse','compact','tail','initial'])generic[n]='<T>(xs: readonly T[]): T[]'
for(const n of ['sortBy','uniqBy'])generic[n]='<T>(xs: readonly T[], f?: ((x: T) => unknown) | keyof T): T[]'
for(const n of ['take','drop','takeRight','dropRight'])generic[n]='<T>(xs: readonly T[], n?: number): T[]'
for(const n of ['union','intersection','difference','xor'])generic[n]='<T>(...xs: readonly (readonly T[])[]): T[]'
for(const n of ['abs','sqrt'])generic[n]='(x: number): number'
for(const n of ['floor','ceil','round'])generic[n]='(x: number, digits?: number): number'
const chainable=['sum','product','mean','min','max','sumBy','meanBy','minBy','maxBy','chunk','partition','groupBy','countBy','keyBy','uniq','uniqBy','sortBy','orderBy','take','drop','takeRight','dropRight','compact','tail','initial','reject']
function method(name){
  // The same signature with the array as this.
  const [,,rest]=/^(<T>)?\(xs: readonly (?:T|number)\[\](?:, )?(.*)$/s.exec(generic[name])??[]
  return '  '+name+'('+(rest??'...a: any[]): any')
}
export function declarations(name){
  if(fullPackages.some(p=>p.name===name))return readFileSync(here+name+'.d.ts','utf8')
  if(name==='stl')return packageExports('stl').map(n=>'export function '+n+(generic[n]??'(...args: any[]): any')).join('\n')+
    '\ndeclare global { interface Array<T> {\n'+chainable.map(method).join('\n')+'\n} }\n'
  if(name==='ui')return page+'export function screen(title: string, subtitle?: string): void\nexport function textInput(label: string): Promise<string>\nexport function metric(label: string, value: unknown): void\n'+
    'export function progressBar(label: string, value: number, max: number): void\nexport function sampleButton(label: string, text: string): void\nexport function clearButton(label: string): void\n'+
    'export function state<T>(name: string, initial: T | (() => T)): { value: T }\n'+
    modules.find(m=>m.name==='ui').elements.filter(e=>!reserved.has(e)).map(e=>'export function '+e+'(attributes: Attributes, ...children: Part[]): Element\nexport function '+e+'(...children: Part[]): Element').join('\n')
  if(name==='charts')return "type Data = readonly number[] | Record<string, number>\nexport function chart(kind: 'line' | 'area' | 'bar' | 'scatter' | 'pie' | 'donut' | 'sparkline', title: string, data: Data): void\n"+
    packageExports('charts').filter(n=>n!=='chart').map(n=>'export function '+n+'(title: string, data: Data): void').join('\n')
  const builtin={readArgs:'(prompt?: string): Promise<string>',args:'(): string[]',exit:'(code?: number): never',readLine:'(prompt?: string): Promise<string | null>',tool:'(name: string, description: string, value: unknown): void'}
  const pkg=modules.find(m=>m.name===name)??projectModule(name)
  const own=new Map([...pkg.source.matchAll(/function\s+(\w+)\s*\(([^)]*)\)\s*(:\s*[\w[\]]+)?/g)].map(([,n,p,r])=>[n,'('+p.split(',').filter(x=>x.trim()).map(x=>x.includes(':')?x.trim():x.trim()+': number').join(', ').replaceAll('bytes','Uint8Array')+')'+(r??': number')]))
  return packageExports(name).map(n=>'export function '+n+(builtin[n]??own.get(n)??'(settings?: Record<string, string | number | boolean> | string, items?: Record<string, string | number>): void')).join('\n')
}

export function check(full,args){
  const effects=args.includes('--effects'),syntax=args.includes('--syntax-only')
  if(args.some(a=>!['--effects','--syntax-only'].includes(a)))throw Error('Usage: tavi check FILE [--effects] [--syntax-only]')
  const why=' • full language'
  if(syntax){console.log('OK '+relative(process.cwd(),full.file)+why);return}
  const ts=createRequire(import.meta.url)(join(tool('typescript'),'lib/typescript.js'))
  const virtual=new Map(),rules=new Map()
  for(const m of full.graph)if(m.tavi){
    const typed=refinements(m.source,true),found=typed.rules,code=derives(typed.code,found,m.file).code
    // Each file is a module even when it imports nothing, so two programs never share names.
    virtual.set(m.file+'.ts',code+'\nexport {}\n')
    for(const r of found)rules.set(m.file+'.ts:'+r.name,r)
  }
  const packages=join(dirname(full.file),'.tavi-types')
  const options={target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.Preserve,moduleResolution:ts.ModuleResolutionKind.Bundler,moduleDetection:ts.ModuleDetectionKind.Force,
    allowImportingTsExtensions:true,skipLibCheck:true,noEmit:true,strict:true,paths:{'undici-types':[tool('undici-types')]},types:[],allowJs:true,resolveJsonModule:true}
  const host=ts.createCompilerHost(options),{fileExists,readFile,getSourceFile}=host
  host.fileExists=f=>virtual.has(f)||fileExists.call(host,f)
  host.readFile=f=>virtual.get(f)??readFile.call(host,f)
  host.getSourceFile=(f,...rest)=>virtual.has(f)?ts.createSourceFile(f,virtual.get(f),options.target,true):getSourceFile.call(host,f,...rest)
  const graph=new Map(full.graph.map(m=>[m.tavi?m.file+'.ts':m.file,m]))
  host.resolveModuleNameLiterals=(literals,from)=>literals.map(({text})=>{
    const m=graph.get(from),i=m?.imports.find(i=>i.spec===text)
    const pkg=i?.pkg??(m?.tavi&&!/^[./]/.test(text)?(()=>{try{packageExports(text,m.pins);return text}catch{return null}})():null)
    if(pkg){
      const file=join(packages,pkg+'.d.ts')
      if(!virtual.has(file))virtual.set(file,declarations(pkg))
      return {resolvedModule:{resolvedFileName:file,extension:'.d.ts',isExternalLibraryImport:false}}
    }
    // A type-only import was dropped from the program, but its file still has to be found here.
    // A file reached only through types is not in the graph. Resolve its imports from where it sits.
    const near=m?.file??(from.endsWith('.tavi.ts')?from.slice(0,-3):null)
    const path=i?.path??(near&&/^[./]/.test(text)?['','.tavi','.ts','/index.tavi'].map(s=>resolve(dirname(near),text)+s).find(p=>fileExists.call(host,p)&&/\.\w+$/.test(p)):null)
    if(path?.endsWith('.tavi')){
      if(!virtual.has(path+'.ts')){const r=refinements(readFileSync(path,'utf8'),true);virtual.set(path+'.ts',derives(r.code,r.rules,path).code+'\nexport {}\n')}
      return {resolvedModule:{resolvedFileName:path+'.ts',extension:'.ts',isExternalLibraryImport:false}}
    }
    return ts.resolveModuleName(text,from,options,host)
  })
  const program=ts.createProgram([...graph.keys(),join(here,'globals.d.ts'),join(tool('@types/node'),'index.d.ts')],options,host),checker=program.getTypeChecker()
  const messages=[],place=(file,at)=>{const p=file.getLineAndCharacterOfPosition(at);return relative(process.cwd(),file.fileName.replace(/\.tavi\.ts$/,'.tavi'))+':'+(p.line+1)+':'+(p.character+1)}
  const ruleOf=type=>{
    // Follow the brand to the declaration it came from.
    for(const p of type?.isIntersection?.()?type.getProperties():[]){
      const name=/__rule_(\w+?)@|__rule_(\w+)$/.exec(p.escapedName)
      if(name)for(const d of p.declarations??[]){const r=rules.get(d.getSourceFile().fileName+':'+(name[1]??name[2]));if(r)return {...r,file:d.getSourceFile().fileName}}
    }
    return null
  }
  const chain=r=>{const out=[r];for(let b=rules.get(r.file+':'+r.base);b;b=rules.get(r.file+':'+b.base))out.push(b);return out}
  const constant=node=>{
    while(ts.isParenthesizedExpression(node))node=node.expression
    if(ts.isNumericLiteral(node))return {value:Number(node.text)}
    if(ts.isStringLiteralLike(node))return {value:node.text}
    if(ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(node.operand))return {value:-Number(node.operand.text)}
    return null
  }
  // Rules are evaluated only when they use nothing but self, literals, operators and pure members.
  const evaluate=(rule,value)=>{
    const words=rule.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g,'""').replace(/\/(?:[^/\\\n]|\\.)+\/[a-z]*\.test/g,'self').replace(/\.\s*[A-Za-z_$][\w$]*/g,'').match(/[A-Za-z_$][\w$]*/g)??[]
    if(/[`;{}[\]]|=>|(^|[^=!<>])=([^=]|$)|\+\+|--/.test(rule.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/(?:[^/\\\n]|\\.)+\/[a-z]*/g,''))||/constructor|__proto__|prototype/.test(rule)||words.some(w=>!['self','Number','Math','true','false','test'].includes(w)))return null
    try{return !!Function('self','"use strict";return ('+rule+')')(value)}catch{return null}
  }
  const expected=(file,start,length)=>{
    let found=null
    const visit=n=>{
      if(n.getStart(file)<=start&&n.end>=start+length){if(ts.isExpression(n)&&n.getStart(file)===start)found??=n;ts.forEachChild(n,visit)}
    }
    visit(file)
    return found
  }
  const literalOf=(file,d)=>{
    // The error may sit on the variable or property name. The literal is its initializer.
    let node=null
    const visit=n=>{
      if(n.pos>d.start||n.end<d.start+d.length)return
      if((ts.isVariableDeclaration(n)||ts.isPropertyAssignment(n)||ts.isPropertyDeclaration(n)||ts.isParameter(n))&&n.name.getStart(file)===d.start&&n.initializer)node=n.initializer
      ts.forEachChild(n,visit)
    }
    visit(file)
    if(!node)node=expected(file,d.start,d.length)
    if(node&&ts.isReturnStatement(node))node=node.expression
    return node
  }
  for(const d of ts.getPreEmitDiagnostics(program)){
    const text=ts.flattenDiagnosticMessageText(d.messageText,'\n')
    if(d.file&&[2322,2345].includes(d.code)){
      let node=literalOf(d.file,d)
      if(!node){const visit=n=>{if(n.getStart(d.file)===d.start&&ts.isReturnStatement(n))node=n.expression;ts.forEachChild(n,visit)};visit(d.file)}
      const want=node&&checker.getContextualType(node),rule=ruleOf(want)??(want?.isUnion?.()?want.types.map(ruleOf).find(Boolean):null)
      if(rule){
        const value=constant(node)
        if(value){
          const broken=chain(rule).map(r=>[r,evaluate(r.rule,value.value)]).find(([,ok])=>ok!==true)
          if(!broken&&typeof value.value===rootType(rule))continue
          if(broken?.[1]===false){messages.push(place(d.file,node.getStart(d.file))+'  '+JSON.stringify(value.value)+' is not a valid '+rule.name+' ('+broken[0].rule+')');continue}
        }
        messages.push(place(d.file,node.getStart(d.file))+'  Expected '+rule.name+'. Use '+rule.name+'.check(value) to test it when the program runs')
        continue
      }
    }
    messages.push((d.file?place(d.file,d.start)+'  ':'')+text+' (TS'+d.code+')')
  }
  function rootType(r){return chain(r).at(-1).base}
  const uses=services(ts,program,checker,graph,packages)
  for(const u of uses)if(u.declared){
    const extra=u.needs.filter(n=>!u.declared.includes(n))
    if(extra.length)messages.push(place(u.file,u.at)+'  '+u.name+' uses '+extra.join(', ')+', which its @needs line does not list')
  }
  if(messages.length)throw Object.assign(Error('\n'+[...new Set(messages)].join('\n')),{})
  if(effects)for(const u of uses)if(u.needs.length)console.log(place(u.file,u.at)+'  '+u.name+' needs '+u.needs.join(', '))
  console.log('OK '+relative(process.cwd(),full.file)+why)
}

// Services a function reaches directly or through the functions it calls. A provide() call supplies the
// services it names to the function it is given, so those do not count beyond it.
function services(ts,program,checker,graph,packages){
  const facts=new Map(),effectsFile=join(packages,'effects.d.ts')
  const target=node=>{
    let s=checker.getSymbolAtLocation(node)
    if(s&&s.flags&ts.SymbolFlags.Alias)s=checker.getAliasedSymbol(s)
    return s
  }
  const nameOf=fn=>fn.name?.getText()??(ts.isVariableDeclaration(fn.parent)||ts.isPropertyAssignment(fn.parent)?fn.parent.name.getText():null)
  const clocks=join(packages,'tasks.d.ts')
  for(const path of graph.keys()){
    const file=program.getSourceFile(path)
    if(!file)continue
    const visit=(node,owner,given)=>{
      if(ts.isFunctionLike(node)&&node.body&&nameOf(node)){
        const doc=ts.isVariableDeclaration(node.parent)?node.parent.parent.parent:node
        const tag=ts.getJSDocTags(doc).find(t=>t.tagName.text==='needs')
        const text=tag&&(typeof tag.comment==='string'?tag.comment:ts.getTextOfJSDocComment(tag.comment)??'')
        const fact={file,at:node.getStart(file),name:nameOf(node),direct:new Set(),calls:[],declared:tag?text.split(/[\s,]+/).filter(Boolean):null}
        facts.set(node,fact)
        owner=fact;given=new Set()
      }
      if(ts.isCallExpression(node)&&target(node.expression)?.name==='provide'&&target(node.expression).declarations?.[0].getSourceFile().fileName===effectsFile){
        const [what,fn]=node.arguments
        const inner=new Set([...given,...(what&&ts.isObjectLiteralExpression(what)?what.properties.map(p=>p.name?.getText()):[])])
        if(what)visit(what,owner,given)
        if(fn)visit(fn,owner,inner)
        return
      }
      if(owner&&ts.isIdentifier(node)&&!ts.isImportSpecifier(node.parent)){
        const s=target(node),d=s?.declarations?.[0],from=d?.getSourceFile().fileName
        if(from===effectsFile&&['files','clock','random','env','net'].includes(s.name)&&!given.has(s.name))owner.direct.add(s.name)
        if(from===clocks&&['sleep','timeout'].includes(s.name)&&!given.has('clock'))owner.direct.add('clock')
        if(d&&graph.has(from)){
          const fn=ts.isFunctionLike(d)?d:ts.isVariableDeclaration(d)&&d.initializer&&ts.isFunctionLike(d.initializer)?d.initializer:null
          if(fn&&fn!==node.parent)owner.calls.push([fn,given])
        }
      }
      ts.forEachChild(node,child=>visit(child,owner,given))
    }
    visit(file,null,new Set())
  }
  for(let moved=true;moved;){
    moved=false
    for(const f of facts.values())for(const [fn,given] of f.calls)for(const n of facts.get(fn)?.direct??[])if(!given.has(n)&&!f.direct.has(n)){f.direct.add(n);moved=true}
  }
  return [...facts.values()].map(f=>({...f,needs:[...f.direct].sort()}))
}
