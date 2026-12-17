// Each list has a bounded set of slots. A per-slot predicate keeps filtered
// values lazy, so reductions need no runtime allocation or intermediate copy.
export const helpers = {
  Arrays: 'range rangeRight times chunk compact concat flatten flattenDeep flattenDepth head first last nth initial tail take takeRight drop dropRight slice reverse fill zip unzip zipWith zipObject fromPairs',
  Collections: 'map flatMap flatMapDeep filter reject partition reduce reduceRight every some find findLast findIndex findLastIndex takeWhile takeRightWhile dropWhile dropRightWhile size isEmpty includes indexOf lastIndexOf sort sortBy orderBy groupBy keyBy countBy',
  Sets: 'uniq uniqBy sortedUniq sortedUniqBy union unionBy intersection intersectionBy difference differenceBy xor without pull pullAll sortedIndex sortedLastIndex sortedIndexOf sortedLastIndexOf',
  Records: 'get has keys values entries toPairs pick omit assign defaults merge mapValues pickBy omitBy',
  Math: 'sum sumBy mean meanBy min max minBy maxBy add subtract multiply divide ceil floor round clamp inRange abs sqrt product',
  Predicates: 'identity constant eq isEqual isNumber isArray isObject isFinite isInteger gt gte lt lte'
}
export const methods=new Set(Object.values(helpers).join(' ').split(' '))
export function scalar(op,a,b,c){
  switch(op){
    case '+':return a+b
    case '-':return a-b
    case '*':return a*b
    case '/':return a/b
    case '%':return a-Math.trunc(a/b)*b
    case '==':return +(a===b)
    case '!=':return +(a!==b)
    case '<':return +(a<b)
    case '>':return +(a>b)
    case '<=':return +(a<=b)
    case '>=':return +(a>=b)
    case 'select':return a!==0&&!Number.isNaN(a)?b:c
    case 'abs':return Math.abs(a)
    case 'trunc':return Math.trunc(a)
    case 'floor':return Math.floor(a)
    case 'ceil':return Math.ceil(a)
    case 'sqrt':return Math.sqrt(a)
    default:throw Error('Unknown numeric operation '+op)
  }
}

export function standardLibrary({add,fail,check,invoke,tick}){
  const numbers=new Map()
  function num(v){
    if(!Number.isFinite(v))fail('Expected a finite number')
    if(!numbers.has(v))numbers.set(v,add('num',[],v))
    return numbers.get(v)
  }
  const binary=(op,...args)=>{
    tick()
    for(const a of args) check(a,'number')
    if(args.every(a=>a.op==='num')){
      const v=scalar(op,...args.map(a=>a.v))
      if(Number.isFinite(v)&&!Object.is(v,-0))return num(v)
    }
    return add(op,args)
  }
  const choose=(p,a,b)=>p.op==='num'?(p.v?a:b):a===b?a:binary('select',p,a,b)
  const truth=a=>choose(check(a,'number'),num(1),num(0))
  const not=a=>choose(a,num(0),num(1))
  const and=(a,b)=>choose(a,b,num(0)), or=(a,b)=>choose(a,num(1),b)
  const key=v=>({type:'key',v:String(v)})
  const record=entries=>({type:'record',fields:new Map(entries)})
  function literal(v){
    if(v?.op==='num'||v?.type==='key')return v.v
    fail('Use a constant key or number')
  }
  function integer(v){
    const n=literal(v)
    if(!Number.isSafeInteger(n))fail('Use a constant integer')
    return n
  }
  function list(items,mask){
    if(items.length>128)fail('Use up to 128 slots per STL array')
    if(mask){
      const indexes=items.map((_,i)=>i).filter(i=>mask[i].op!=='num'||mask[i].v)
      items=indexes.map(i=>items[i])
      mask=indexes.map(i=>mask[i])
      if(mask.every(p=>p.op==='num'))mask=null
    }
    return {type:items.every(x=>x.type==='number')?'number[]':'array',items,mask}
  }
  function fixed(a){
    if(!a?.items)fail('Expected an array')
    if(a.mask)fail('This operation needs a fixed length. Reduce the filtered values first')
    return a.items
  }
  function equal(a,b){
    tick()
    if(a===b&&a.type!=='number')return num(1)
    if(a.type!==b.type)return num(0)
    if(a.type==='number')return binary('==',a,b)
    if(a.type==='key')return num(+(a.v===b.v))
    if(a.fields)return a.fields.size===b.fields.size?[...a.fields].reduce((p,[k,v])=>b.fields.has(k)?and(p,equal(v,b.fields.get(k))):num(0),num(1)):num(0)
    if(a.items&&fixed(a).length===fixed(b).length)return a.items.reduce((p,v,i)=>and(p,equal(v,b.items[i])),num(1))
    return num(0)
  }
  function run(name,args){
    tick()
    if(!methods.has(name))fail('Unknown STL helper '+name)
    const [a,b,c,d]=args
    let rest=args.slice(1)
    function arity(lo,hi=lo){
      if(args.length<lo||args.length>hi)fail(name+' expects '+(lo===hi?lo:lo+' to '+hi)+' arguments')
    }
    arity(1,128)
    const call=(fn,...xs)=>invoke(fn,xs)
    const rec=x=>x?.fields??fail('Expected a record')
    if(['isArray','isObject','isNumber','identity','constant'].includes(name)){
      arity(1)
      if(name==='identity')return a
      if(name==='constant')return {type:'callback',run:()=>a}
      return num(+(name==='isArray'?!!a.items:name==='isObject'?!!(a.fields||a.items):a.type==='number'))
    }
    if(name==='eq'||name==='isEqual'){arity(2);return equal(a,b)}
    const math=new Map(Object.entries({add:'+',subtract:'-',multiply:'*',divide:'/',gt:'>',gte:'>=',lt:'<',lte:'<='}))
    if(math.has(name)){arity(2);return binary(math.get(name),a,b)}
    if(['abs','sqrt','isFinite','isInteger'].includes(name)){
      arity(1)
      if(name==='isFinite')return binary('<=',binary('abs',a),num(Number.MAX_VALUE))
      if(name==='isInteger')return and(run('isFinite',[a]),equal(a,binary('trunc',a)))
      return binary(name,a)
    }
    if(['floor','ceil','round'].includes(name)){
      arity(1,2)
      const digits=b?integer(b):0
      if(Math.abs(digits)>15)fail('Precision must be between -15 and 15')
      const scale=num(10**digits),v=binary('*',a,scale)
      return binary('/',name==='round'?binary('floor',binary('+',v,num(0.5))):binary(name,v),scale)
    }
    if(name==='clamp'||name==='inRange'){
      arity(2,3)
      const lo=c?b:num(0),hi=c??b
      if(name==='clamp')return choose(binary('>',a,hi),hi,c?choose(binary('<',a,lo),lo,a):a)
      return choose(binary('<',lo,hi),and(binary('>=',a,lo),binary('<',a,hi)),and(binary('>=',a,hi),binary('<',a,lo)))
    }
    if(['range','rangeRight','times'].includes(name)){
      if(name==='times')arity(2);else arity(1,3)
      const start=b&&name!=='times'?integer(a):0,end=integer(b&&name!=='times'?b:a)
      const step=c?integer(c):start>end?-1:1
      const length=Math.max(0,Math.ceil((end-start)/(step||1)))
      if(length>128)fail('Use up to 128 slots per STL array')
      const xs=Array.from({length:name==='times'&&end<0?0:length},(_,i)=>name==='times'?call(b,num(i)):num(start+i*step))
      return list(name==='rangeRight'?xs.reverse():xs)
    }
    if(name==='get'||name==='has'){
      arity(2,name==='has'?2:3)
      let v=a
      for(const k of String(literal(b)).split('.'))v=v?.fields?.get(k)??(v?.items&&/^\d+$/.test(k)?fixed(v)[Number(k)]:undefined)
      if(name==='has')return num(+(v!==undefined))
      return v??c??fail('Missing key. Pass a default value to get')
    }
    if(['merge','assign','defaults'].includes(name)){
      function combine(x,y){
        tick()
        const out=record(rec(x))
        for(const [k,v] of rec(y)){
          const prev=out.fields.get(k)
          if(name==='defaults'&&prev)continue
          out.fields.set(k,name==='merge'&&prev?.fields&&v.fields?combine(prev,v):v)
        }
        return out
      }
      return args.reduce(combine,record([]))
    }
    if(name==='fromPairs'||name==='zipObject'){
      arity(name==='fromPairs'?1:2)
      const xs=fixed(a)
      const pairs=name==='fromPairs'?xs.map(fixed):xs.map((k,i)=>[k,fixed(b)[i]])
      return record(pairs.map(([k,v])=>[String(literal(k)),v??fail('Missing pair value')]))
    }
    if(a.fields){
      const pairs=[...a.fields]
      if(['pick','omit'].includes(name)){
        arity(2,128)
        const names=rest.flatMap(v=>v.items?fixed(v):[v]).map(x=>String(literal(x)))
        return record(pairs.filter(([k])=>names.includes(k)===(name==='pick')))
      }
      if(['mapValues','pickBy','omitBy'].includes(name)){
        arity(2)
        if(name==='mapValues')return record(pairs.map(([k,v])=>[k,call(b,v,key(k))]))
        return record(pairs.filter(([k,v])=>!!literal(call(b,v,key(k)))===(name==='pickBy')))
      }
      if(name==='size'||name==='isEmpty'||name==='values'||name==='keys'||name==='entries'||name==='toPairs'){
        arity(1)
        if(name==='size')return num(pairs.length)
        if(name==='isEmpty')return num(+!pairs.length)
        return list(pairs.map(([k,v])=>name==='keys'?key(k):name==='values'?v:list([key(k),v])))
      }
      return run(name,[list(pairs.map(([,v])=>v)),...rest])
    }
    if(!a.items)fail(name+' expects an array or record')
    const xs=a.items,mask=a.mask,yes=i=>mask?.[i]??num(1)
    const len=()=>mask?mask.reduce((s,p)=>binary('+',s,p),num(0)):num(xs.length)
    const select=pred=>list(xs,xs.map((v,i)=>and(yes(i),truth(pred(v,i)))))
    const backwards=()=>list([...xs].reverse(),mask&&[...mask].reverse())
    if(name==='size'||name==='isEmpty'){arity(1);return name==='size'?len():not(len())}
    if(name==='reverse'){arity(1);return backwards()}
    if(name==='compact'){arity(1);return select(v=>v)}
    if(name==='concat'){
      const values=[],keep=[]
      for(const x of args){
        if(x.items){values.push(...x.items);keep.push(...(x.mask??x.items.map(()=>num(1))))}
        else{values.push(x);keep.push(num(1))}
      }
      return list(values,keep)
    }
    if(['flatten','flattenDeep','flattenDepth'].includes(name)){
      arity(1,name==='flattenDepth'?2:1)
      const out=[]
      function visit(x,depth){
        tick()
        if(x.items&&depth>0)for(const item of fixed(x))visit(item,depth-1)
        else out.push(x)
      }
      visit(a,1+(name==='flattenDeep'?128:b?integer(b):1))
      return list(out)
    }
    if(name==='chunk'){
      arity(1,2);fixed(a)
      const n=b?integer(b):1
      return list(n<=0?[]:Array.from({length:Math.ceil(xs.length/n)},(_,i)=>list(xs.slice(i*n,(i+1)*n))))
    }
    if(['zip','unzip','zipWith'].includes(name)){
      if(name==='zipWith')arity(2,128)
      if(name==='unzip')arity(1)
      const arrays=(name==='unzip'?fixed(a):name==='zipWith'?args.slice(0,-1):args).map(fixed)
      if(arrays.some(x=>x.length!==arrays[0].length))fail('Zip requires equal lengths')
      return list((arrays[0]??[]).map((_,i)=>{
        const row=arrays.map(x=>x[i])
        return name==='zipWith'?call(args.at(-1),...row):list(row)
      }))
    }
    if(name==='slice'||name==='fill'){
      arity(name==='fill'?2:1,name==='fill'?4:3)
      const copy=[...fixed(a)]
      return list(name==='fill'?copy.fill(b,c?integer(c):0,d?integer(d):undefined):copy.slice(b?integer(b):0,c?integer(c):undefined))
    }
    const ranks=()=>{
      let j=num(0)
      return xs.map((_,i)=>{const rank=j;j=binary('+',j,yes(i));return rank})
    }
    if(['head','first','last','nth'].includes(name)){
      arity(1,name==='nth'?3:1)
      const index=name==='last'?-1:b?integer(b):0
      if(!mask)return xs.at(index)??c??fail('Index out of bounds. Use nth(array, index, fallback)')
      const pos=index<0?binary('+',len(),num(index)):num(index),ix=ranks()
      return xs.reduce((out,v,i)=>choose(and(yes(i),equal(pos,ix[i])),check(v,'number'),out),check(c??num(0),'number'))
    }
    if(['tail','initial','take','takeRight','drop','dropRight'].includes(name)){
      arity(1,['tail','initial'].includes(name)?1:2)
      const n=Math.max(0,b?integer(b):1)
      if(name==='initial'||name.endsWith('Right'))return run('reverse',[run(name==='takeRight'?'take':'drop',[backwards(),num(n)])])
      const ix=ranks()
      return select((_,i)=>binary(name==='take'?'<':'>=',ix[i],num(n)))
    }
    if(['groupBy','countBy','keyBy'].includes(name)){
      arity(2)
      const groups=new Map()
      for(const v of fixed(a)){
        const k=String(literal(call(b,v)))
        if(!groups.has(k))groups.set(k,[])
        groups.get(k).push(v)
      }
      return record([...groups].map(([k,vs])=>[k,name==='groupBy'?list(vs):name==='countBy'?num(vs.length):vs.at(-1)]))
    }
    if(['map','flatMap','flatMapDeep','filter','reject','partition','every','some','find','findLast','findIndex','findLastIndex','takeWhile','dropWhile','takeRightWhile','dropRightWhile'].includes(name)){
      arity(2,['find','findLast'].includes(name)?3:2)
      const ix=ranks()
      const ys=xs.map((v,i)=>call(b,v,ix[i]))
      if(name==='map')return list(ys,mask)
      if(name.startsWith('flatMap'))return run(name==='flatMap'?'flatten':'flattenDeep',[list(ys,mask)])
      const ps=ys.map(truth)
      const matching=()=>select((_,i)=>ps[i]),other=()=>select((_,i)=>not(ps[i]))
      if(name==='filter')return matching()
      if(name==='reject')return other()
      if(name==='partition')return list([matching(),other()])
      if(name==='every')return not(run('size',[other()]))
      if(name==='some')return truth(run('size',[matching()]))
      if(name.startsWith('find')){
        const index=name.endsWith('Index')
        let out=index?num(-1):check(c??num(0),'number')
        for(let k=0;k<xs.length;k++){
          const i=name.startsWith('findLast')?k:xs.length-k-1
          out=choose(and(yes(i),ps[i]),index?ix[i]:check(xs[i],'number'),out)
        }
        return out
      }
      let taking=num(1)
      const flags=[]
      for(let k=0;k<xs.length;k++){
        const i=name.includes('Right')?xs.length-k-1:k
        taking=and(taking,or(not(yes(i)),ps[i]))
        flags[i]=name.startsWith('drop')?not(taking):taking
      }
      return select((_,i)=>flags[i])
    }
    if(['sum','product','mean','min','max','sumBy','meanBy','minBy','maxBy','reduce','reduceRight'].includes(name)){
      const reduce=name.startsWith('reduce'),by=name.endsWith('By')
      arity(reduce?2:by?2:1,reduce?3:by?2:1)
      const extreme=/^(min|max)/.test(name)
      if(!xs.length&&(extreme||name.startsWith('mean')||reduce&&!c))fail(name+' needs a nonempty array or an initial value')
      let out=reduce&&c?check(c,'number'):num(name==='product'?1:0),best=num(0),seen=num(0)
      for(let j=0;j<xs.length;j++){
        const i=name==='reduceRight'?xs.length-j-1:j,v=xs[i],x=by?call(b,v):v
        if(reduce){
          const next=(!c&&seen.op==='num'&&!seen.v)?v:check(call(b,out,v),'number')
          out=choose(yes(i),c?next:choose(seen,next,check(v,'number')),out)
        }else if(extreme){
          const better=or(not(seen),binary(name.startsWith('min')?'<':'>',x,best))
          const use=and(yes(i),better)
          best=choose(use,x,best)
          out=choose(use,check(v,'number'),out)
        }else out=choose(yes(i),binary(name==='product'?'*':'+',out,x),out)
        seen=or(seen,yes(i))
      }
      return name.startsWith('mean')?choose(seen,binary('/',out,len()),num(0)):out
    }
    if(['includes','indexOf','lastIndexOf','sortedIndex','sortedLastIndex','sortedIndexOf','sortedLastIndexOf'].includes(name)){
      arity(2)
      if(name==='sortedIndex'||name==='sortedLastIndex')return run('size',[select(v=>binary(name==='sortedIndex'?'<':'<=',v,b))])
      const ix=ranks()
      let out=num(-1)
      for(let k=0;k<xs.length;k++){
        const i=name.toLowerCase().includes('last')?k:xs.length-k-1
        out=choose(and(yes(i),equal(xs[i],b)),ix[i],out)
      }
      return name==='includes'?binary('>=',out,num(0)):out
    }
    if(name==='sort'||name==='sortBy'||name==='orderBy'){
      arity(1,name==='sort'?1:name==='sortBy'?2:3)
      const direction=c?literal(c):'asc'
      if(!['asc','desc'].includes(direction))fail('Use "asc" or "desc"')
      const vs=[...xs],ks=xs.map(v=>check(b?call(b,v):v,'number')),ps=xs.map((_,i)=>yes(i))
      // Stable insertion network. Move inactive slots to the end.
      for(let i=1;i<xs.length;i++)for(let j=i;j>0;j--){
        const swap=and(ps[j],or(not(ps[j-1]),binary(direction==='desc'?'<':'>',ks[j-1],ks[j])))
        if(swap.op==='num'&&!swap.v)break
        for(const data of [vs,ks,ps]){
          const l=data[j-1],r=data[j]
          data[j-1]=choose(swap,r,l);data[j]=choose(swap,l,r)
        }
      }
      return list(vs,ps)
    }
    if(['uniq','uniqBy','sortedUniq','sortedUniqBy'].includes(name)){
      arity(name.endsWith('By')?2:1)
      const keys=b?xs.map(x=>call(b,x)):xs
      return select((_,i)=>{
        let keep=num(1)
        for(let j=0;j<i;j++)keep=and(keep,not(and(yes(j),equal(keys[i],keys[j]))))
        return keep
      })
    }
    if(name==='without'||name==='pull'){arity(2,128);return run('difference',[a,list(rest)])}
    if(name==='pullAll'){arity(2);return run('difference',args)}
    if(['union','unionBy','difference','differenceBy','intersection','intersectionBy','xor'].includes(name)){
      const by=name.endsWith('By')?rest.pop():null
      if(name.endsWith('By')&&!by)fail('Expected a callback')
      const unique=vs=>by?run('uniqBy',[vs,by]):run('uniq',[vs])
      if(name.startsWith('union'))return unique(run('concat',[a,...rest]))
      if(name==='xor')return unique(run('concat',args.map((v,i)=>run('difference',[v,...args.filter((_,j)=>j!==i)]))))
      const project=v=>by?call(by,v):v
      const others=rest.map(x=>list(fixed(x).map(project)))
      const common=name.startsWith('intersection')
      const result=select(v=>{
        const projected=project(v)
        return others.reduce((keep,other)=>{
          const found=run('includes',[other,projected])
          return and(keep,common?found:not(found))
        },num(1))
      })
      return common?unique(result):result
    }
    fail('Unsupported STL operation '+name)
  }
  return {num,key,record,list,fixed,run,binary,choose,truth}
}
