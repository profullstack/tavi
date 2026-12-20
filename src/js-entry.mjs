import {stripTypeScriptTypes,createRequire} from 'node:module'
const require=createRequire(import.meta.url)
export const isScript=file=>typeof file==='string'&&/\.[cm]?[jt]s$/.test(file)

// A real static tavi: import opts into the portable compiler. No project
// code executes on the build host. Use token positions, never string
// replacement inside comments, regular expressions or other string literals.
export function deviceSource(file,source){
  if(!isScript(file)||!source.includes('tavi:')||!source.includes('import'))return null
  let code=source
  if(/\.[cm]?ts$/.test(file)){
    try{code=stripTypeScriptTypes(source,{mode:'strip'})}
    catch(e){if(!/\bfrom\s*['"]tavi:/.test(source))return null;throw e}
  }
  const tokens=[]
  const {parse}=require('./vendor/acorn/acorn.mjs')
  let ast
  try{ast=parse(code,{ecmaVersion:'latest',sourceType:'module',onToken:tokens,allowHashBang:true})}
  catch(e){
    if(/\bfrom\s*['"]tavi:/.test(code))throw e
    return null
  }
  const imports=ast.body.filter(x=>x.type==='ImportDeclaration')
  if(!imports.some(x=>x.source.value.startsWith('tavi:')))return null
  const specs=new Set()
  for(const decl of imports){
    if(!/^tavi:[a-z][\w-]*$/.test(decl.source.value))throw Error('Device programs only import tavi: packages. Use a separate script for Node or browser imports.')
    if(!decl.specifiers.length||decl.specifiers.some(s=>s.type!=='ImportSpecifier'||s.local.name!==s.imported.name))
      throw Error('Device imports require named exports without aliases')
    specs.add(decl.source.start)
  }
  const logs=new Map()
  for(const node of ast.body){
    const call=node.expression
    if(node.type==='ExpressionStatement'&&call?.type==='CallExpression'&&
        call.callee.type==='MemberExpression'&&!call.callee.computed&&call.callee.object.name==='console'&&call.callee.property.name==='log')
      logs.set(call.callee.start,call.callee.end)
  }
  let result='',end=0
  for(const token of tokens){
    if(token.start<end)continue
    const gap=code.slice(end,token.start)
    result+=gap.replace(/[^\r\n]/g,' ')
    end=token.end
    if(logs.has(token.start)){result+='print';end=logs.get(token.start)}
    else if(token.type.label==='string')result+=JSON.stringify(specs.has(token.start)?token.value.slice(5):token.value)
    else result+=code.slice(token.start,token.end)
  }
  return result
}
