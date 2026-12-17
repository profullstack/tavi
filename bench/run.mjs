import fs from 'node:fs'
const b=fs.readFileSync(process.argv[2])
const words=process.argv[3]==='words'
for(let j=0;j<14;j++){
  const start=process.hrtime.bigint()
  let count=0,prev=true
  if(words){
    for(let i=0;i<b.length;i++){
      const c=b[i],sep=c===32||(c>=9&&c<=13)
      count+=prev&&!sep?1:0
      prev=sep
    }
  }else for(let i=0;i<b.length;i++)count+=b[i]===10?1:0
  const elapsed=process.hrtime.bigint()-start
  console.log(count,String(elapsed))
}
