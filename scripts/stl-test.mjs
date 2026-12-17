import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {compile} from '../src/compiler.mjs'
import {modules} from '../src/modules.mjs'
import {wasm} from '../src/wasm.mjs'
import {dispatch} from '../src/mcp.mjs'

const helpers=modules.find(m=>m.name==='stl').exports
const prefix='import { '+helpers.join(',')+' } from "stl"\n'
const examples=`
sum(range(1,5)) 10
first(rangeRight(3)) 2
sum(times(4,i=>i*2)) 12
chunk([1,2,3],2)[1][0] 3
size(compact([0,1,2])) 2
last(concat([1],2,[3])) 3
sum(flatten([[1],[2]])) 3
sum(flattenDeep([[[1]],2])) 3
sum(flattenDepth([[[1]],2],2)) 3
head([2]) 2
nth([3,4],-1) 4
sum(initial([1,2,3])) 3
sum(tail([1,2,3])) 5
sum(take([1,2,3],2)) 3
sum(takeRight([1,2,3],2)) 5
sum(drop([1,2,3],2)) 3
sum(dropRight([1,2,3],2)) 1
sum(slice([1,2,3],1,3)) 5
reverse([4,6])[0] 6
sum(fill([1,2,3],5,1,2)) 9
zip([1,2],[3,4])[1][0] 2
unzip([[1,2],[3,4]])[0][1] 3
sum(zipWith([1,2],[3,4],add)) 10
get(zipObject(["x"],[3]),"x") 3
get(fromPairs([["x",3]]),"x") 3
sum(map([1,2],x=>x*2)) 6
sum(flatMap([1,2],x=>[x,x])) 6
sum(flatMapDeep([1,2],x=>[[x,x]])) 6
sum(filter([1,2],x=>x>1)) 2
sum(reject([1,2],x=>x>1)) 1
sum(partition([1,2],x=>x>1)[0]) 2
reduce([1,2,3],(a,b)=>a+b,1) 7
reduceRight([1,2,3],subtract) 0
every([1,2],x=>x<3) 1
some([1,2],x=>x>1) 1
find([3,2],x=>x>1) 3
findLast([3,2],x=>x>1) 2
findIndex([3,2],x=>x<3) 1
findLastIndex([3,2],x=>x>4) -1
sum(takeWhile([3,2,1],x=>x>1)) 5
sum(takeRightWhile([3,2,1],x=>x<3)) 3
sum(dropWhile([3,2,1],x=>x>1)) 1
sum(dropRightWhile([3,2,1],x=>x<3)) 3
isEmpty([]) 1
includes([4,5],5) 1
indexOf([4,5,4],4) 0
lastIndexOf([4,5,4],4) 2
sort([9,1,3])[1] 3
sortBy([-2,1],abs)[0] 1
orderBy([1,3],identity,"desc")[0] 3
get(groupBy([1,2,3],x=>x%2),1).sum() 4
get(keyBy([1,2,3],x=>x%2),1) 3
get(countBy([1,2,3],x=>x%2),1) 2
sum(uniq([1,2,2])) 3
size(uniqBy([-1,1],abs)) 1
size(sortedUniq([1,1,2])) 2
size(sortedUniqBy([-1,1],abs)) 1
sum(union([1,1],[1,2])) 3
size(unionBy([1],[-1],abs)) 1
sum(intersection([1,1,2],[1])) 1
sum(intersectionBy([-1,2],[1],abs)) -1
sum(difference([1,2],[1])) 2
sum(differenceBy([1,2],[-1],abs)) 2
sum(xor([1,2],[2,3])) 4
sum(without([1,2],1)) 2
sum(pull([1,2],1)) 2
sum(pullAll([1,2],[2])) 1
sortedIndex([1,2,2],2) 1
sortedLastIndex([1,2,2],2) 3
sortedIndexOf([1,2,2],2) 1
sortedLastIndexOf([1,2,2],2) 2
has({a:{b:4}},"a.b") 1
size(keys({a:1,b:2})) 2
sum(values({a:1,b:2})) 3
entries({a:1})[0][1] 1
toPairs({a:9})[0][1] 9
sum(values(pick({a:1,b:2},["b"]))) 2
sum(values(omit({a:1,b:2},"b"))) 1
get(assign({x:1},{x:2}),"x") 2
get(defaults({x:1},{x:2}),"x") 1
get(merge({a:{b:1}},{a:{c:2}}),"a.b") 1
get(mapValues({x:1},x=>x*2),"x") 2
size(pickBy({a:1,b:2},x=>x>1)) 1
size(omitBy({a:1,b:2},x=>x>1)) 1
sumBy([{n:1},{n:2}],"n") 3
mean([3,5]) 4
average([3,5]) 4
meanBy([1,2],x=>x*2) 3
min([1,2]) 1
max([1,2]) 2
minBy([-2,1],abs) 1
maxBy([-2,1],abs) -2
multiply(2,4) 8
divide(4,2) 2
ceil(2.1) 3
floor(2.1) 2
round(2.5) 3
clamp(12,0,10) 10
inRange(2,1,3) 1
sqrt(4) 2
product([2,3]) 6
sum(times(3,constant(2))) 6
eq(2,2) 1
isEqual([1,2],[1,3]) 0
isNumber(2) 1
isArray([1]) 1
isObject({}) 1
isFinite(1/0) 0
isInteger(1.2) 0
gt(2,1) 1
gte(2,2) 1
lt(1,2) 1
lte(1,1) 1
`
for(const h of helpers)assert.ok(new RegExp('\\b'+h+'\\b').test(examples),h)
const cases=examples.trim().split('\n').map(line=>line.split(' '))
const dir=mkdtempSync(join(tmpdir(),'tavi-stl-'))
function check(source,tests){
  const path=join(dir,'input.tavi')
  writeFileSync(path,source)
  execFileSync('./tavi',['build',path,'--out',dir])
  const ir=compile(source)
  const app=new WebAssembly.Instance(new WebAssembly.Module(wasm(ir))).exports
  for(const [input,expected] of tests){
    const bytes=Buffer.from(input)
    new Uint8Array(app.memory.buffer,1024,bytes.length).set(bytes)
    app.evaluate(bytes.length)
    const native=execFileSync(join(dir,'app'),[],{input,encoding:'utf8'}).trim().split('\n').map(Number)
    assert.deepEqual(native,expected)
    assert.deepEqual([...new Float64Array(app.memory.buffer,0,expected.length)],expected)
  }
}
try{
  for(let i=0;i<cases.length;i+=35){
    const group=cases.slice(i,i+35)
    check(prefix+group.map(([expr])=>'print('+expr+')').join('\n'),[['',group.map(([,v])=>Number(v))]])
  }
  const source=`import {sum, floor, sqrt, uniq, reduce} from "lodash"
const t = await readText()
const n = t.words()
const xs: number[] = [n, 5, 1, n]
const selected = xs.filter(x => x >= 2)
print(sum(selected))
print(xs.sort().last())
print(sum(uniq(xs)))
print(reduce(xs,(a,b) => a + b,0))
print(floor(sqrt(n)))
print(n % 2)
print(selected.map((v,i)=>v*i).sum())
print(xs.filter(x=>x>10).size())
print(xs.findIndex(x=>x===5))`
  check(source,[['a b c',[11,5,9,12,1,1,11,0,1]],['',[5,5,6,6,0,0,0,0,1]],['a b c d e',[15,5,6,16,2,1,15,0,0]]])
  const reply=dispatch('tools/call',{name:'tavi_run',arguments:{source,input:'a b c'}})
  assert.equal(reply.content[0].text.split('\n')[0],'11')
  assert.equal(compile('import {lineChart} from "charts" const xs=[3,1,2] lineChart("Test",xs.sort())').ui.charts[0].values.join(','),'1,2,3')
  for(const bad of ['const x:number[]=[1,"a"] print(x)','print(range(129))','print([1][2])','print(get({},"a"))','print(sum(["bad"]))','print(isEqual({a:1,a:2},{}))'])assert.throws(()=>compile(prefix+bad))
}finally{rmSync(dir,{recursive:true,force:true})}
console.log('PASS • '+helpers.length+' STL helpers, dynamic callbacks, native, WebAssembly, chart data and MCP')
