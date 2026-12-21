// The leaderboard feature: @profullstack/leaderboard ranking the numbers the program prints.
// tavi sync rewrites this file. Scores live in TAVI_DATA_DIR/leaderboard.sqlite when that
// directory is set (a container volume, c0mpute apps --state), otherwise in memory.
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createLeaderboard,memoryStore,sqlStore} from '../vendor/leaderboard/src/index.js'

const id=label=>label.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||'score'

async function openStore(dir){
  if(!dir)return memoryStore()
  const {DatabaseSync}=await import('node:sqlite')
  mkdirSync(dir,{recursive:true})
  const db=new DatabaseSync(join(dir,'leaderboard.sqlite'))
  db.exec('PRAGMA journal_mode=WAL')
  const store=sqlStore({execute:async({sql,args=[]})=>{
    const statement=db.prepare(sql)
    if(/^\s*(select|with)\b/i.test(sql))return {rows:statement.all(...args)}
    statement.run(...args)
    return {rows:[]}
  }})
  await store.migrate()
  return store
}

export default async function leaderboard({options,items},config,env=process.env){
  const boards={},metrics=new Map()
  for(const {label,title} of items){
    boards[id(label)]={label:title,metric:id(label),unit:label,side:'use'}
    metrics.set(label,id(label))
  }
  const basePath=options.path??'/leaderboard'
  const lb=createLeaderboard({siteName:options.name??config.title,siteUrl:options.site??env.TAVI_PUBLIC_URL??'',basePath,
    store:await openStore(env.TAVI_DATA_DIR),boards,...(options.ladder?{ladder:true}:{})})
  return {
    routes:[basePath,basePath+'.json',basePath+'/embed.js'],
    handle:request=>lb.handle(request),
    // POST /run with {"player": "id", "name": "Shown name"} records this run's numbers.
    // Without the auth feature the player id is whatever the caller sends.
    async ran({body,result,user,accounts}){
      // With the auth feature on, the player is the signed-in account and nothing the caller types.
      const player=accounts?user?.id:body?.player
      if(typeof player!=='string'||!/^[\w.@:-]{1,64}$/.test(player))return
      const scores={}
      for(const output of result.outputs)
        if(metrics.has(output.label)&&typeof output.value==='number'&&Number.isFinite(output.value))scores[metrics.get(output.label)]=output.value
      if(!Object.keys(scores).length)return
      const name=accounts?user.name:typeof body?.name==='string'?body.name.slice(0,60):undefined
      const badges=await lb.record({player,name,metrics:scores})
      result.leaderboard={player,recorded:scores,badges:(badges??[]).map(b=>b.label??b.id??b),board:basePath}
    }
  }
}
