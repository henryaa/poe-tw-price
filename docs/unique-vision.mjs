// 單件圖示的外觀比對。與整頁掃價共用 tools/board.py 的 12×12 亮度及 6×6 色差，
// 不依賴格線、物品文字或擷取位置。一般物品也參與排名，避免硬猜成一件傳奇。
const N=12, pixels=N*N
const weights=Float32Array.from({length:pixels},(_,i)=>{
 const x=i%N,y=i/N|0
 return !x||!y||x===11||y===11 ? .28 : x<4&&y<3 ? .62 : 1
})
function normalize(a,lo,hi,factor){
 let mag=0
 for(let i=lo;i<hi;i++)mag+=a[i]*a[i]
 const k=Math.sqrt(factor/Math.max(1,mag))
 for(let i=lo;i<hi;i++)a[i]*=k
 return mag
}
function feature(lum,colors){
 const v=new Float32Array(216)
 let sum=0,total=0
 for(let i=0;i<pixels;i++){
  const m=weights[i]*weights[i]
  sum+=lum[i]*m;total+=m
 }
 for(let i=0;i<pixels;i++)v[i]=(lum[i]-sum/total)*weights[i]
 if(normalize(v,0,144,.84)<total*12)return null
 // 將色差去中心，減少紅色未鑑定底、藍色倉庫底和影片濾鏡的影響。
 for(let c=0;c<72;c+=36){
  let mean=0
  for(let i=0;i<36;i++)mean+=colors[c+i]/36
  for(let i=0;i<36;i++)v[144+c+i]=colors[c+i]-mean*.86
 }
 normalize(v,144,216,.16)
 return v
}
export function buildIconIndex(pack,items){
 if(pack?.game!==2||pack.v!==1||!Array.isArray(pack.rows))throw Error('圖示索引版本不符')
 const byName=new Map(),groups=new Map(),seen=new Map()
 for(const item of items){
  if(!byName.has(item.tw))byName.set(item.tw,[])
  byName.get(item.tw).push(item)
 }
 for(const [w,h,names,code] of pack.rows){
  if(!names.length||code.length!==288||![1,2,3,4].includes(w)||![1,2,3,4].includes(h))continue
  const key=w+'/'+h+'/'+code
  let entry=seen.get(key)
  if(!entry){
   const raw=Int8Array.from(atob(code),v=>v.charCodeAt(0))
   const vector=feature(raw,raw.subarray(pixels))
   if(!vector)continue
   entry={vector,items:[],ratio:w/h}
   if(!groups.has(entry.ratio))groups.set(entry.ratio,[])
   groups.get(entry.ratio).push(entry)
   seen.set(key,entry)
  }
  const other=names.filter(name=>!byName.has(name))
  if(other.length)entry.other=other
  for(const name of names)for(const item of byName.get(name)||[]){
   if(pack.columns?.[code]&&!pack.columns[code].includes(item.base))continue
   if(!entry.items.includes(item))entry.items.push(item)
  }
 }
 return groups
}

// 積分圖讓多組裁切比例、四周留白與偏移都能在本機快速試比。
function sampler({width:w,height:h,data}){
 const stride=w+1,l=new Float64Array(stride*(h+1)),a=new Float64Array(l.length),b=new Float64Array(l.length)
 const hist=new Uint32Array(256)
 for(let y=0,p=0;y<h;y++){
  let L=0,A=0,B=0
  for(let x=0;x<w;x++,p+=4){
   const i=(y+1)*stride+x+1,alpha=data[p+3]/255
   const r=data[p]*alpha+10*(1-alpha),g=data[p+1]*alpha+10*(1-alpha),z=data[p+2]*alpha+38*(1-alpha)
   const v=r*.39+g*.53+z*.08
   hist[v|0]++
   L+=v;A+=(r-z)*.5;B+=g-(r+z)*.5
   l[i]=l[i-stride]+L;a[i]=a[i-stride]+A;b[i]=b[i-stride]+B
  }
 }
 let bg=0,area=0
 while(bg<255&&(area+=hist[bg])<w*h*.15)bg++
 const lum=new Float32Array(144),colors=new Float32Array(72)
 function sample([cx,cy,sw,sh]){
  colors.fill(0)
  const x0=cx-sw/2,y0=cy-sh/2
  for(let y=0;y<N;y++){
   const t=Math.round(y0+sh*y/N),end=Math.max(t+1,Math.round(y0+sh*(y+1)/N))
   const y1=Math.max(0,t),y2=Math.min(h,end)
   for(let x=0;x<N;x++){
    const left=Math.round(x0+sw*x/N),right=Math.max(left+1,Math.round(x0+sw*(x+1)/N))
    const x1=Math.max(0,left),x2=Math.min(w,right),k=y*N+x
    if(x2<=x1||y2<=y1){lum[k]=bg;continue}
    const p=y1*stride+x1,q=y1*stride+x2,r=y2*stride+x1,s=y2*stride+x2
    const n=(x2-x1)*(y2-y1),total=(end-t)*(right-left)
    lum[k]=(l[s]+l[p]-l[q]-l[r]+(total-n)*bg)/total
    const j=(y>>1)*6+(x>>1)
    colors[j]+=(a[s]+a[p]-a[q]-a[r])/total*.25
    colors[j+36]+=(b[s]+b[p]-b[q]-b[r])/total*.25
   }
  }
  return feature(lum,colors)
 }
 return sample
}
const none=(reason,score=0)=>({kind:'none',reason,matches:[],score})
export function identifyIcon(image,index){
 const {width:w,height:h,data}=image
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16||w*h>3000000||data?.length!==w*h*4)return none('size')
 const sample=sampler(image),ranked=[]
 const test=(v,rect,row)=>{
  if(!v)return
  const ref=row.entry.vector
  let dot=0
  for(let i=0;i<144;i++)dot+=v[i]*ref[i]
  if(dot<.39||dot+.161<row.score)return
  for(let i=144;i<216;i++)dot+=v[i]*ref[i]
  if(dot>row.score){row.score=dot;row.rect=rect}
 }
 for(const [ratio,entries] of index){
  const aspect=Math.abs(Math.log(w/h/ratio))
  if(aspect>.85)continue
  const rows=entries.map(entry=>({entry,score:0}))
  const fitW=Math.min(w,h*ratio),fitH=fitW/ratio
  const check=rect=>{
   const v=sample(rect)
   if(v)for(const row of rows)test(v,rect,row)
  }
  const offsets=[-.16,-.08,0,.08,.16]
  for(const scale of [1,.91,.82,.71,1.12,.6]){
   for(const dx of offsets)for(const dy of offsets){
    if(scale>1&&(dx||dy))continue
    if(scale>.9&&(Math.abs(dx)>.08&&fitW>.9*w||Math.abs(dy)>.08&&fitH>.9*h))continue
    check([w*(.5+dx),h*(.5+dy),fitW*scale,fitH*scale])
   }
  }
  if(aspect>.03&&aspect<.49){
   for(const scale of [1,.86,1.14])check([w/2,h/2,w*scale,h*scale])
  }
  for(const row of rows)if(row.rect)ranked.push(row)
 }
 const order=(x,y)=>y.score-x.score
 ranked.sort(order)
 // 只替相近候選微調位置和長寬，避免任意拉伸讓不相干的外觀命中。
 for(const row of ranked.slice(0,30)){
  for(const step of [.05,.026,.016]){
   for(const axis of [0,1,2,3]){
    const original=row.rect
    for(const sign of [-1,1]){
     const r=original.slice()
     r[axis]+=r[axis%2+2]*step*sign*(axis>=2?1.55:1)
     test(sample(r),r,row)
    }
   }
  }
  row.score-=.022*Math.abs(Math.log(w/h/row.entry.ratio))
 }
 ranked.sort(order)
 if(!ranked.length)return none('empty')
 const top=ranked[0],score=top.score
 if(score<.69)return none('weak',score)
 if(!top.entry.items.length||top.entry.other){
  const possible=score>=.82&&top.entry.items.length?Array.from(new Set(top.entry.items.map(item=>item.tw))):[]
  return {...none('other',score),possible,bases:top.entry.other||[]}
 }
 const choices=new Set(top.entry.items)
 const margin=score-(ranked.find(r=>!r.entry.items.some(item=>choices.has(item)))?.score||0)
 for(const row of ranked.slice(1,4)){
  if(score-row.score>.055)break
  for(const item of row.entry.items)choices.add(item)
 }
 const matches=[...choices]
 const firm=score>=.825&&margin>=.055&&matches.length===1
 return {kind:firm?'match':'candidate',reason:matches.length>1?'shared':'similar',matches,score,margin}
}
