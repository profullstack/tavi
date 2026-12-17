import {readFileSync} from 'node:fs'
const data=readFileSync(0),task=process.argv[2]
let x=0,y=0,z=0,prev=true
const [a,b,c]=task==='binary'?[0,127,255]:[10,9,33]
if(task==='summary'){
 for(const v of data){
   const sep=v===32||(v>=9&&v<=13)
   x+=Number(prev&&!sep);prev=sep;y+=Number((v&192)!==128);z+=Number(v===10)
 }
}else for(const v of data){x+=Number(v===a);y+=Number(v===b);z+=Number(v===c)}
console.log([x,y,z,data.length].join('\n'))
