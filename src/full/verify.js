// A small explicit-state model checker. It visits every state a model can reach, nearest first,
// so the path it reports to a broken rule is a shortest one.
function key(v){
  if(v===null||typeof v!=='object')return typeof v==='bigint'?v+'n':Object.is(v,-0)?'0':typeof v==='string'?JSON.stringify(v):String(v)
  if(Array.isArray(v))return '['+v.map(key).join()+']'
  if(v instanceof Set)return 'S{'+[...v].map(key).sort().join()+'}'
  if(v instanceof Map)return 'M{'+[...v].map(([a,b])=>key(a)+':'+key(b)).sort().join()+'}'
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+key(v[k])).join()+'}'
}
const copy=v=>{
  if(v===null||typeof v!=='object')return v
  if(Array.isArray(v))return v.map(copy)
  if(v instanceof Set)return new Set([...v].map(copy))
  if(v instanceof Map)return new Map([...v].map(([a,b])=>[copy(a),copy(b)]))
  return Object.assign(Object.create(Object.getPrototypeOf(v)),Object.fromEntries(Object.entries(v).map(([k,x])=>[k,copy(x)])))
}
// {init, actions, next, rules}. next may change the state it is given or return a new one.
// Return null from next when an action cannot happen in that state.
export function explore({init,actions,next,rules={},deadlock=false,limit=100000}){
  const starts=(typeof init==='function'?[init()]:Array.isArray(init)?init:[init]).map(copy)
  const seen=new Map(),queue=[]
  const path=k=>{
    const steps=[]
    for(let e=seen.get(k);e;e=seen.get(e.from))steps.unshift({action:e.action,state:e.state})
    return steps
  }
  const visit=(state,action,from)=>{
    const k=key(state)
    if(seen.has(k))return null
    seen.set(k,{state,action,from})
    queue.push(k)
    for(const [rule,holds] of Object.entries(rules))
      if(!holds(copy(state)))return {ok:false,rule,states:seen.size,complete:false,path:path(k)}
    return null
  }
  for(const s of starts){const broken=visit(s,null,undefined);if(broken)return broken}
  for(let i=0;i<queue.length;i++){
    const at=queue[i],{state}=seen.get(at)
    let moved=false
    for(const action of typeof actions==='function'?actions(copy(state)):actions){
      const draft=copy(state),result=next(draft,action)
      if(result===null)continue
      moved=true
      const broken=visit(result===undefined?draft:copy(result),action,at)
      if(broken)return broken
      if(seen.size>limit)return {ok:false,rule:null,states:seen.size,complete:false,path:[]}
    }
    if(deadlock&&!moved)return {ok:false,rule:'no action is possible',states:seen.size,complete:false,path:path(at)}
  }
  return {ok:true,rule:null,states:seen.size,complete:true,path:[]}
}
export class ModelError extends Error{
  constructor(report){
    super(report.rule===null?'Stopped after '+report.states+' states. Raise limit or make the model smaller'
      :'Broken rule: '+report.rule+'\n'+report.path.map((s,i)=>'  '+i+'. '+(s.action===null?'start':typeof s.action==='string'?s.action:JSON.stringify(s.action))+'  '+key(s.state)).join('\n'))
    this.name='ModelError';this.report=report
  }
}
// Throw unless every reachable state was visited and kept every rule.
export function prove(model){
  const report=explore(model)
  if(!report.ok)throw new ModelError(report)
  return report
}
