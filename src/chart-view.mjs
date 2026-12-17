import $ from './charts.js'
const colors=['#087966','#6257be','#cc6028','#2277bb','#ba4268','#92701a','#338b3d']
export function mountCharts(target,charts){
  const plots=charts.map(c=>{
    const box=document.createElement('div'),el=document.createElement('div')
    box.style.cssText='min-width:0;grid-column:1/-1;background:white;padding:16px;border:1px solid #d7dfd4;border-radius:14px;margin-top:12px'
    if(c.kind==='sparkline'){
      const heading=document.createElement('strong')
      heading.textContent=c.title
      heading.style.cssText='font-size:16px;margin-bottom:8px'
      box.append(heading)
    }
    box.append(el)
    target.append(box)
    return {box,el,c,dynamic:c.values.some(v=>typeof v!=='number')}
  })
  return {
    draw(values){
      for(const p of plots){
        if(p.api&&!p.dynamic)continue
        const {kind,title,labels}=p.c
        const circular=kind==='pie'||kind==='donut'
        const data=p.c.values.map((v,i)=>{
          const num=typeof v==='number'?v:values[v.slot]
          const value=!Number.isFinite(num)||circular&&num<0?0:num
          return {point:labels[i]??i+1,value}
        })
        if(p.api)p.api.update(data)
        else p.api=$(p.el).chart(kind,data,{title,colors,zero:true,...(circular?{max:data.length}:{}),height:kind==='sparkline'?46:kind==='donut'||kind==='pie'?196:215})
      }
    },
    destroy(){for(const p of plots){p.api?.destroy();p.box.remove()}}
  }
}
