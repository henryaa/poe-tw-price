// 只處理使用者主動擷取的一張靜態圖。沒有滑鼠操作、重複擷取或連線。
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
function valid(image){
  const {data,width:w,height:h}=image
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<60||h<60||w*h>9000000||data?.length!==w*h*4)throw Error('畫面太小或尺寸不正確，請換一張清晰的物品格截圖。')
}

// 累計橫、直兩方向的細金棕色邊線。多格物品會遮住部分分隔線，不能要求每一格都有框。
function projections({width:w,height:h,data:a},left,right,gray,top=0,bottom=h){
  const x=new Float32Array(w),y=new Float32Array(h)
  const gap=Math.max(2,Math.min(5,Math.round(h/340)))
  const dx=gap*4,dy=w*dx
  for(let j=Math.max(gap,top);j<Math.min(h-gap,bottom);j++){
    let i=j*w*4+left*4
    for(let k=left;k<right;k++,i+=4){
      const r=a[i],g=a[i+1],b=a[i+2]
      if(gray){
        if(r<13||r>168)continue
        if(k>=gap&&k<w-gap)x[k]+=clamp((r-Math.max(a[i-dx],a[i+dx])-3)/20,0,1)
        y[j]+=clamp((r-Math.max(a[i-dy],a[i+dy])-3)/20,0,1)
        continue
      }
      if(r<22||r>182||r<g||g<b||r-b<5||g<r*.54)continue
      const gold=Math.min(1,(r-b)*.063)
      if(k>=gap&&k<w-gap)x[k]+=gold*clamp((2*r-a[i-dx]-a[i+dx]-8)/90,0,1)
      y[j]+=gold*clamp((2*r-a[i-dy]-a[i+dy]-8)/90,0,1)
    }
  }
  return [x,y]
}
function series(a,n,minP,maxP,span){
  const len=a.length,fit=new Float32Array(len),peaks=[]
  for(let i=1;i<len-1;i++){
    fit[i]=(a[i]+.36*(a[i-1]+a[i+1]))/span
    if(a[i]>.038*span&&a[i]>a[i-1]&&a[i]>=a[i+1])peaks.push(i)
  }
  peaks.sort((i,j)=>a[j]-a[i])
  peaks.length=Math.min(48,peaks.length)
  peaks.sort((i,j)=>i-j)
  const found=[],seen=new Set()
  for(let i=0;i<peaks.length;i++)for(let j=i+1;j<peaks.length;j++){
    const length=peaks[j]-peaks[i]
    for(let num=Math.max(4,Math.ceil(length/maxP));num<=Math.min(n,Math.floor(length/minP));num++){
      const p=length/num
      for(let b=0;b<=n-num;b++){
        const origin=peaks[i]-b*p
        if(origin< -2.5||origin+n*p>len+2.5)continue
        const token=Math.round(origin)*10000+Math.round(p*10)
        if(seen.has(token))continue
        seen.add(token)
        let weight=0,count=0
        for(let k=0;k<=n;k++){
          const at=Math.round(origin+k*p)
          const v=Math.max(fit[at]||0,(fit[at-1]||0)*.79,(fit[at+1]||0)*.79)
          if(v>.055)count++
          weight+=Math.min(v,.65)
        }
        if(count<Math.ceil(n*.46))continue
        found.push({origin,p,score:weight/(n+1),count})
      }
    }
  }
  found.sort((a,b)=>b.score-a.score)
  const best=[]
  for(const t of found){
    if(best.some(b=>Math.abs(t.origin-b.origin)<3&&Math.abs(t.p-b.p)<.36))continue
    best.push(t)
    if(best.length===32)break
  }
  return best
}

function edgeScore({width:w,height:h,data:a},grid,inspectBorder=false,extent=false){
  const {x,y,cols,rows,dx,dy}=grid
  let score=0,count=0
  const d=Math.max(2,Math.round(dx*.055))
  const line=(px,py,sx,sy,steps,axis)=>{
    let best=0
    for(let offset=-1;offset<=1;offset++){
      let s=0
      for(let t=0;t<steps;t++){
        const xx=Math.round(px+sx*(t+.5))+(axis===4?offset:0)
        const yy=Math.round(py+sy*(t+.5))+(axis===4?0:offset)
        if(xx<d||xx>=w-d||yy<d||yy>=h-d)continue
        const i=(yy*w+xx)*4,r=a[i],g=a[i+1],b=a[i+2]
        if(grid.gray){
          if(r>=13&&r<168)s+=clamp((r-Math.max(a[i-axis*d],a[i+axis*d])-3)/20,0,1)
          continue
        }
        if(r<18||r>200||r<=b+4||g<b||r<g)continue
        s+=Math.min(1,(r-b)/16)*clamp((2*r-a[i-axis*d]-a[i+axis*d])/86,0,1)
      }
      best=Math.max(best,s/steps*(offset===0?1:.91))
    }
    score+=Math.min(best,.82)
    if(best>.12)count++
    return best
  }
  const borders=[]
  const v=c=>line(x+dx*c,y,0,dy/7,rows*7,4)
  const hline=r=>line(x,y+dy*r,dx/7,0,cols*7,w*4)
  for(let c=0;c<=cols;c++){
    const strength=v(c)
    if(c===0||c===cols)borders.push(strength)
  }
  let horizontal=0
  for(let r=0;r<=rows;r++){
    const strength=hline(r)
    if(strength>.18)horizontal++
    if(r===0||r===rows)borders.push(strength)
  }
  const result={alignment:score/(cols+rows+2),count}
  if(inspectBorder){
    result.borders=borders
    result.outside=[v(-1),v(cols+1),hline(-1),hline(rows+1)]
  }
  if(extent){
    result.horizontal=horizontal
    // 最後一條橫線可能是按鈕的裝飾。確認縱線有穿過末列，且到框外便停止。
    const strip=(pos,vertical)=>{
      let sum=0
      const end=vertical?cols:rows
      for(let k=0;k<=end;k++)sum+=vertical?
        line(x+dx*k,y+dy*pos,0,dy/7,7,4):line(x+dx*pos,y+dy*k,dx/7,0,7,w*4)
      return sum/(end+1)
    }
    result.extensions=[strip(-1,false),strip(cols,false),strip(-1,true),strip(rows,true)]
    const first=strip(0,true),last=strip(rows-1,true)
    result.stops=first+last+strip(0,false)+strip(cols-1,false)-
      result.extensions.reduce((sum,v)=>sum+v,0)
    // 只在候選框可能勝出時逐列檢查，避免把五列背包和上下的裝備欄、快捷列拼成整頁。
    result.fullHeight=()=>{
      const min=Math.max(.2,result.alignment*.5)
      let weak=Number(first<min)+Number(last<min)
      for(let r=1;r<rows-1;r++)if(strip(r,true)<min&&++weak>2)return false
      return true
    }
  }
  return result
}

// 邊框內的線要延伸到兩端，框外則不應再有完整的一排。只取所有線的平均值時，
// 一整欄裝備會比框外的風景還弱，壓縮後容易向右錯一至數欄。
function boundaryFit(edges){
  let contrast=0
  for(let i=0;i<4;i++){
    // 外側單獨的一條裝飾線不足以證明還有一欄，須同時有格線朝該方向延伸。
    const beyond=Math.min(edges.outside[i],edges.extensions[i]*1.6)
    contrast+=Math.max(0,edges.borders[i]-.12)-1.25*clamp(beyond-.15,0,.65)
  }
  return edges.alignment+.105*contrast+.1*edges.stops
}

// 只在手框附近找格線，兩端都限制在原位的五分之一格內，絕不跳到相鄰格。
function fitAxis(profile,start,pitch,count,span){
  const radius=Math.max(2,pitch*.2)
  const peaks=[]
  for(let k=0;k<=count;k++){
    const center=start+k*pitch
    let best=0,at=0
    for(let i=Math.max(1,Math.ceil(center-radius));i<=Math.min(profile.length-2,center+radius);i++){
      const value=profile[i]+.36*(profile[i-1]+profile[i+1])
      if(value>best){at=i;best=value}
    }
    if(best>span*.07)peaks.push({k,at,weight:Math.min(1,best/(span*.45))})
  }
  // 避開價標、金框和道具邊緣。先找最多線支持的間距，再以內點微調。
  let match=null,highest=0
  for(const a of peaks)for(const b of peaks){
    if(b.k-a.k<count*.45)continue
    const step=(b.at-a.at)/(b.k-a.k),origin=a.at-a.k*step
    if(Math.abs(origin-start)>radius||Math.abs(origin+count*step-start-count*pitch)>radius)continue
    const aligned=peaks.filter(p=>Math.abs(p.at-origin-step*p.k)<=1.1)
    const score=aligned.reduce((total,p)=>total+p.weight*(1-.4*Math.abs(p.at-origin-step*p.k)),0)
    if(aligned.length>=Math.ceil(count*.5)&&score>highest){highest=score;match=aligned}
  }
  if(!match)return null
  let w=0,x=0,y=0,xx=0,xy=0
  for(const p of match){
    w+=p.weight;x+=p.k*p.weight;y+=p.at*p.weight
    xx+=p.k*p.k*p.weight;xy+=p.k*p.at*p.weight
  }
  const step=(w*xy-x*y)/(w*xx-x*x),origin=(y-step*x)/w
  if(Math.abs(origin-start)>radius||Math.abs(origin+count*step-start-count*pitch)>radius)return null
  return [origin,step]
}
function refineGrid(image,g,gray){
  const {x,y,cols,rows,dx,dy}=g
  const right=x+dx*cols,bottom=y+dy*rows
  // 壓縮容易吃掉細線的顏色，微調格距時改看同一區域的亮度峰值。
  const [px,py]=projections(image,Math.max(0,Math.floor(x-dx*.24)),Math.min(image.width,Math.ceil(right+dx*.24)),true,
    Math.max(0,Math.floor(y-dy*.24)),Math.min(image.height,Math.ceil(bottom+dy*.24)))
  const u=fitAxis(px,x,dx,cols,dy*rows),v=fitAxis(py,y,dy,rows,dx*cols)
  if(!u||!v||Math.abs(u[1]-v[1])>Math.max(.8,dx*.015))return g
  // 峰值取的是像素索引，Canvas 取樣則以像素中心為準。
  const [start,top]=[Math.max(0,u[0]+.5),Math.max(0,v[0]+.5)]
  const next={...g,x:start,y:top,dx:Math.min(u[1],(image.width-start)/cols),
    dy:Math.min(v[1],(image.height-top)/rows),gray}
  if(next.dx<16||next.dy<16)return g
  const q=edgeScore(image,{...next,gray:true})
  if(q.count<Math.ceil((rows+cols)*.56)||q.alignment<.21||q.alignment<edgeScore(image,{...g,gray:true}).alignment-.055)return g
  if(g.manual)next.gray=q.alignment>edgeScore(image,{...next,gray:false}).alignment
  return next
}

export function cropGrid(image,rect,cols=12,rows=10){
  valid(image)
  const {x,y,w,h}=rect
  if(![x,y,w,h,cols,rows].every(Number.isFinite)||![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=16)||x<0||y<0||x+w>image.width+.5||y+h>image.height+.5||
      w/cols<16||h/rows<16||Math.abs((w/cols)/(h/rows)-1)>.13)throw Error('請沿完整物品格的外框框選，並確認欄數和列數。')
  const grid={x,y,cols,rows,dx:w/cols,dy:h/rows,manual:true}
  return cols===12&&[10,11,12].includes(rows)?refineGrid(image,grid,rows===11):grid
}

// 固定格子相對截圖的座標。只用四側短條比對邊框，格子內的物品可以全部變動。
// 不把下一張圖的微小估算差加回原框，連續多次也不會慢慢漂移。
function rim(image,g){
  const {width,height,data}=image
  const {x,y,dx,dy,cols,rows}=g
  const sides=[]
  for(let side=0;side<4;side++){
    const vertical=side<2,far=side%2
    const edge=vertical?x+far*dx*cols:y+far*dy*rows
    const out=far?1:-1
    const values=[]
    for(const shift of [-.02,0,.04,.1,.19,.28]){
      const pos=Math.round(edge+out*shift*(vertical?dx:dy))
      if(pos<0||pos>=(vertical?width:height))continue
      for(let i=0;i<48;i++){
        const px=vertical?pos:clamp(Math.floor(x+(i+.5)*dx*cols/48),0,width-1)
        const py=vertical?clamp(Math.floor(y+(i+.5)*dy*rows/48),0,height-1):pos
        const j=(py*width+px)*4
        values.push(Math.round((data[j]+2*data[j+1]+data[j+2])/4))
      }
    }
    sides.push(values)
  }
  return sides
}
export function rememberGrid(image,grid){
  valid(image)
  const g={...grid}
  if(g.manual&&g.gray==null)g.gray=edgeScore(image,{...g,gray:true}).alignment>edgeScore(image,{...g,gray:false}).alignment
  const edges=edgeScore(image,g,true)
  return {width:image.width,height:image.height,grid:g,edges,rim:rim(image,g)}
}
// 同一頁會因燭火、場景動畫、JPEG 微小色差而逐幀不同。只接受外框已吻合，
// 而且格內每個像素皆近似的畫面。數量、徽章或任何小圖示改動都需重新辨識。
export function sameGridContent(a,b,g){
  if(!a||!b||!g||a.width!==b.width||a.height!==b.height)return false
  const x=Math.max(0,Math.round(g.x)),y=Math.max(0,Math.round(g.y))
  const endX=Math.min(a.width,Math.round(g.x+g.cols*g.dx)),endY=Math.min(a.height,Math.round(g.y+g.rows*g.dy))
  if(x>=endX||y>=endY)return false
  const before=a.data,after=b.data
  let changed=0
  const limit=(endX-x)*(endY-y)*.03
  for(let r=y;r<endY;r++){
    const end=(r*a.width+endX)*4
    for(let i=(r*a.width+x)*4;i<end;i+=4){
      const diff=Math.max(Math.abs(before[i]-after[i]),Math.abs(before[i+1]-after[i+1]),Math.abs(before[i+2]-after[i+2]))
      if(diff>8||diff>2&&++changed>limit)return false
    }
  }
  return true
}

export function matchingGrid(image,frame){
  if(!frame||frame.width!==image.width||frame.height!==image.height)return null
  valid(image)
  const {grid:g,edges:before}=frame
  const after=edgeScore(image,g,true)
  // 即使背景全黑，整格平移也會少一條原本的外框，或在外側多出完整分隔線。
  if(before.borders.some((edge,i)=>edge>.27&&after.borders[i]<edge*.28)||
     before.outside.some((edge,i)=>edge<.13&&after.outside[i]>.43))return null
  const sides=rim(image,g).map((values,i)=>{
    const old=frame.rim[i]
    if(!values.length||values.length!==old.length)return 0
    return values.filter((v,j)=>Math.abs(v-old[j])<=10).length/values.length
  })
  // 只看內部格線無法分辨整整偏一欄或一列，還要核對各邊的外框。
  // 手動框選可能沒有清楚的格線，這時要求外框比對更嚴格。
  const exact=sides.every(s=>s>=.94)
  const aligned=after.alignment>=Math.max(.14,before.alignment*.56)&&
    after.count>=Math.max(4,before.count*.56)
  if(!aligned&&(!exact||!g.manual&&before.alignment>=.14))return null
  if(!exact&&(Math.min(...sides)<.36||sides.filter(s=>s>=.63).length<3))return null
  return {...g}
}

// 暫緩道具時紅色外框會蓋住金線，首欄又常被保留徽章填滿。
// 只在同時看見長邊與相鄰的橫邊時採信，避免把格內紅底裝備當成外框。
function ritualRim({width,height,data},{x,y,dx,dy,cols,rows}){
  if(rows!==10)return false
  const red=(u,v)=>{
    const px=Math.floor(x+dx*u),py=Math.floor(y+dy*v)
    if(px<0||py<0||px>=width||py>=height)return false
    const i=(py*width+px)*4,r=data[i],g=data[i+1],b=data[i+2]
    return r>32&&r>2*g&&b>g&&r>1.35*b
  }
  const covered=(vertical,far)=>{
    let hits=0
    for(let i=0;i<48;i++){
      const t=(i+.5)/48
      for(const d of [.03,.06,.1]){
        if(vertical?red(far?cols+d:-d,rows*t):red(cols*t,far?rows+d:-d)){
          hits++;break
        }
      }
    }
    return hits/48
  }
  return (covered(true,false)>.65||covered(true,true)>.65)&&
    (covered(false,false)>.24||covered(false,true)>.24)
}

// 祭祀用金棕色格線。商店的細灰線需要另外比對兩側的亮度差。
function findGrid(image,gray){
  valid(image)
  const {width:w,height:h}=image
  const columns=12,maximum=Math.min(w/columns,h/10)+.65
  if(maximum<16)return null
  const min=Math.max(16,maximum*.28)
  const windows=w>h*1.35?[[0,Math.floor(w*.64)],[0,w]]:[[0,w]]
  let best=null,rank=-Infinity
  function consider(grid,projection){
    const q=edgeScore(image,grid,true,true)
    if(q.count<Math.ceil((grid.rows+columns)*.58)||q.alignment<.18)return
    if(q.horizontal<8)return
    const bonus=.05*projection
    const quality=boundaryFit(q)+bonus
    if(quality>rank&&q.fullHeight()){rank=quality;best={...grid,score:q.alignment+bonus}}
  }
  for(const [start,end] of windows){
    const [xs,ys]=projections(image,start,end,gray)
    const horizontal=series(xs,columns,min,maximum,h)
    if(!horizontal.length)continue
    // 亮度能用來找淡掉的祭祀金線，不代表一定是十一列商店。
    for(const rows of (gray ? [11,10,12] : [10,12])){
      const vertical=series(ys,rows,min,maximum,Math.min(end-start,h*1.15))
      const candidates=[]
      for(const cx of horizontal)for(const cy of vertical){
        if(Math.abs(cx.p-cy.p)>.72)continue
        const grid={x:cx.origin,y:cy.origin,dx:cx.p,dy:cy.p,cols:columns,rows,gray}
        candidates.push({grid,score:cx.score+cy.score-.15*Math.abs(cx.p-cy.p)})
      }
      candidates.sort((a,b)=>b.score-a.score)
      for(const c of candidates.slice(0,34))consider(c.grid,c.score)
      if(candidates.length){
        // 補查投影排名可能淘汰的整格位移。橫直各取相鄰的完整範圍。
        const {grid,score}=candidates[0]
        for(let i=-3;i<=3;i++)for(let j=-2;j<=2;j++){
          if(!i&&!j)continue
          const x=grid.x+i*grid.dx,y=grid.y+j*grid.dy
          if(x<0||y<0||x+columns*grid.dx>w||y+rows*grid.dy>h)continue
          consider({...grid,x,y},score)
        }
      }
    }
    if(best?.score>.35)break
  }
  if(!best)return null
  best.x=clamp(best.x,0,w-1)
  best.y=clamp(best.y,0,h-1)
  best.dx=Math.min((w-best.x)/best.cols,best.dx)
  best.dy=Math.min((h-best.y)/best.rows,best.dy)
  if(best.rows===11)return best
  const refined=refineGrid(image,best,gray)
  if(refined.rows===10&&!ritualRim(image,refined)){
    for(const shift of [-1,1,-2,2,-3,3]){
      const x=refined.x+shift*refined.dx
      if(x<0||x+columns*refined.dx>w)continue
      const candidate={...refined,x}
      if(!ritualRim(image,candidate))continue
      const q=edgeScore(image,candidate,true,true)
      if(q.horizontal>=8&&q.fullHeight()&&q.alignment>=refined.score-.18)return candidate
    }
  }
  return refined
}

export function detectGrid(image){
  const gold=findGrid(image,false)
  if(gold?.score>=.34)return gold
  const shop=findGrid(image,true)
  return shop?.score>.35?shop:gold
}

// 12 × 12 亮度 + 6 × 6 色差。圖示左上堆疊數字、右上費用圖和底部字樣不宜主導判斷。
const size=12, pixels=144
function weights(w,h){
  const arr=new Float32Array(pixels)
  for(let i=0;i<pixels;i++){
    const c=i%size,r=i/size|0
    const left=c*w,right=(11-c)*w,top=r*h,bottom=(11-r)*h
    arr[i]=Math.min(top<4&&left<4 ? .02:1,top<4&&right<4 ? .02:1,bottom<4&&w===1&&h===1 ? .015:1,
      Math.min(left,right,top,bottom)<1 ? .001:1)
  }
  return arr
}

function vector(luma,colour,mask){
  let total=0,av=0,mag=0,cNorm=0
  for(let i=0;i<pixels;i++){av+=luma[i]*mask[i];total+=mask[i]}
  av/=total
  const v=new Float32Array(216)
  for(let i=0;i<pixels;i++){
    const x=(luma[i]-av)*Math.sqrt(mask[i])
    mag+=x*x;v[i]=x
  }
  for(let c=0;c<72;c++){
    const i=(c%6)*2+((c%36)/6|0)*24
    const x=colour[c]*Math.sqrt((mask[i]+mask[i+1]+mask[i+12]+mask[i+13])*.25)
    cNorm+=x*x;v[pixels+c]=x
  }
  const l=Math.sqrt(.78/Math.max(mag,1)),k=Math.sqrt(.22/Math.max(cNorm,1))
  for(let i=0;i<216;i++)v[i]*=i<pixels?l:k
  return v
}
// 祭祀保留中的物品有金框與右下徽章。只在確實看到徽章時減弱該角和外框，
// 並把其餘未被遮住的下半部納入比對，其他格子仍使用原來的特徵。
function markedMask(){
  const mask=weights(1,1)
  for(let y=1;y<11;y++)for(let x=1;x<11;x++){
    let value=mask[y*size+x]
    if(x>=7&&y>=7)value=.001
    else if(y>=8)value=1
    else if(x<=3&&y===4)value=.02
    if(x===1||x===10||y===1||y===10)value*=.1
    mask[y*size+x]=value
  }
  return mask
}

export function recognitionIndex(pack){
  if(pack.game!==2||pack.v!==1||!Array.isArray(pack.rows))throw Error('外觀資料版本不符。')
  const groups=new Map()
  for(const [w,h,names,code] of pack.rows){
    if(!(w>=1&&w<=2&&h>=1&&h<=4&&names.length&&code.length===288))continue
    const key=w+'x'+h
    if(!groups.has(key))groups.set(key,{w,h,mask:weights(w,h),entries:[]})
    const group=groups.get(key)
    const values=Int8Array.from(atob(code),v=>v.charCodeAt(0))
    const add=g=>g.entries.push({names,feature:vector(values,values.subarray(pixels),g.mask)})
    add(group)
    if(w===1&&h===1){
      group.marked??={w,h,mask:markedMask(),entries:[]}
      add(group.marked)
    }
  }
  return [...groups.values()]
}

// 將整張格子一次縮成規格一致的取樣格。物品跨格時，合併取樣後只比對一次。
function cellsFor(image,grid){
  const {x,y,cols,rows,dx,dy}=grid
  const {width,height,data}=image
  const w=cols*size,h=rows*size,stepX=dx/size,stepY=dy/size
  const plane=new Float32Array(w*h*3)
  const tiles=Array.from({length:rows*cols},(_,i)=>({col:i%cols,row:i/cols|0,lit:0,blue:0,peak:0,badge:0,gold:0}))
  for(let j=0;j<h;j++)for(let k=0;k<w;k++){
    const x1=clamp(Math.round(x+stepX*k),0,width-1),x2=clamp(Math.round(x+stepX*(k+1)),x1+1,width)
    const y1=clamp(Math.round(y+stepY*j),0,height-1),y2=clamp(Math.round(y+stepY*(j+1)),y1+1,height)
    let r=0,g=0,b=0
    for(let py=y1;py<y2;py++)for(let px=x1;px<x2;px++){
      const at=(py*width+px)*4
      r+=data[at];g+=data[at+1];b+=data[at+2]
    }
    const n=(x2-x1)*(y2-y1)
    r/=n;g/=n;b/=n
    const p=(j*w+k)*3
    plane[p]=r*.39+g*.53+b*.08
    plane[p+1]=(r-b)*.5;plane[p+2]=g-(r+b)*.5
    const tx=k%size,ty=j%size,t=tiles[(j/size|0)*cols+(k/size|0)]
    if(tx===0||tx===11||ty===0||ty===11){
      if(r>b+18&&g>b+6&&r>=g&&r>40)t.gold++
    }else{
      if(tx>=8&&ty>=8&&r>b+22&&g>b+8&&r>=g&&plane[p]>80)t.badge++
      if(plane[p]>40)t.lit++
      if(g>r+14&&g>b+14&&g>20||b>r+13&&b>22||r>b+12&&r>28)t.blue++
      t.peak=Math.max(plane[p],t.peak)
    }
  }
  for(const t of tiles)t.on=t.blue>=20||t.lit>=6&&t.peak>58
  return {tiles,plane,stride:w}
}
function sample(plane,stride,t,group){
  const {w,h,mask}=group
  const lum=new Float32Array(144),c=new Float32Array(72)
  for(let j=0;j<12;j++)for(let i=0;i<12;i++){
    const bin=(j>>1)*6+(i>>1)
    for(let a=0;a<h;a++)for(let b=0;b<w;b++){
      const p=((t.row*12+j*h+a)*stride+(t.col*12+i*w+b))*3
      lum[j*12+i]+=plane[p]
      c[bin]+=plane[p+1];c[bin+36]+=plane[p+2]
    }
  }
  return vector(lum,c,mask)
}
function similarity(a,b){
  let s=0
  for(let i=0;i<216;i++)s+=a[i]*b[i]
  return s
}
function bestMatches(feature,group){
  let best=null,runner=null,top=-1,second=-1
  for(const entry of group.entries){
    const score=similarity(feature,entry.feature)
    if(score>top){second=top;runner=best;top=score;best=entry}
    else if(score>second){second=score;runner=entry}
  }
  return {score:top,margin:top-second,names:best?.names||[],alt:runner?.names||[]}
}
const labelFor=(col,row)=>String.fromCharCode(65+col)+(row+1)
export function identify(image,grid,index){
  valid(image)
  const {rows,cols}=grid
  const {tiles,plane,stride}=cellsFor(image,grid)
  const candidates=[]
  for(const tile of tiles){
    if(!tile.on)continue
    for(const group of index){
      const {w,h}=group,{col,row}=tile
      if(col+w>cols||row+h>rows)continue
      const area=[]
      for(let j=0;j<h;j++)for(let k=0;k<w;k++)area.push(tiles[(row+j)*cols+col+k])
      if(area.some(x=>!x.on))continue
      let result=bestMatches(sample(plane,stride,tile,group),group)
      if(group.marked&&rows!==11&&tile.gold>=15&&tile.badge>=5){
        const alt=bestMatches(sample(plane,stride,tile,group.marked),group.marked)
        const agrees=alt.names.some(name=>result.names.includes(name))
        if(alt.score>=.8&&alt.margin>=.07&&alt.score>result.score&&(agrees||result.score<.7&&alt.score-result.score>.14))result=alt
      }
      if(w*h===1)tile.guess=result
      if(result.score<(w*h===1 ? .58:.65))continue
      candidates.push({tile,w,h,area,...result})
    }
  }
  // 商人的整排長型裝備常被插槽、綠色反白或浮動提示遮住。只有在同列已有三件
  // 同尺寸鄰件且整塊都呈佔用時才併為待核對區，區內若有清楚的小圖示則照常辨識。
  if(rows===11){
    for(let row=0;row<=rows-4;row++){
      const anchors=candidates.filter(v=>v.tile.row===row&&v.w===2&&v.h===4&&v.score>.71)
      for(const offset of [0,1]){
        const peers=anchors.filter(a=>a.tile.col%2===offset)
        if(peers.length<3)continue
        for(let col=offset;col<cols-1;col+=2){
          const tile=tiles[row*cols+col]
          const area=Array.from({length:8},(_,i)=>tiles[(row+(i>>1))*cols+col+(i%2)])
          if(area.some(t=>!t.on)||candidates.some(v=>v.score>.8&&v.area.some(t=>area.includes(t))))continue
          if(candidates.some(v=>v.tile===tile&&v.w===2&&v.h===4))continue
          candidates.push({tile,w:2,h:4,area,score:0,margin:0,names:[],alt:[],bundle:true})
        }
      }
    }
  }
  const picked=[]
  const priority=c=>(c.bundle ? .81:c.score)+.019*c.w*c.h
  candidates.sort((a,b)=>priority(b)-priority(a))
  function add(tile,w,h,guess={}){
    const {col,row}=tile
    const {score=0,margin=0,names=[],alt=[]}=guess
    const certain=names.length===1&&score>=.76&&margin>=.052
    picked.push({col,row,w,h,at:labelFor(col,row),score,margin,certain,
      name:certain?names[0]:'',suggestions:score>=.54?[...new Set([...names,...(margin<.1?alt:[])])]:[]})
  }
  for(const c of candidates){
    if(c.area.some(t=>t.used))continue
    for(const t of c.area)t.used=true
    add(c.tile,c.w,c.h,c)
  }
  for(const t of tiles)if(t.on&&!t.used)add(t,1,1,t.guess)
  return picked.sort((a,b)=>a.row-b.row||a.col-b.col)
}

// 由同一張圖的前景反查格距，避免裝備外框或其他工具的價標導致首欄偏移。
export function scanBoard(image,index,manual=null,previous=null){
  const reuse=manual?null:matchingGrid(image,previous)
  const base=manual||reuse||detectGrid(image)
  if(!base)return null
  let best=null
  const seen=new Set()
  function attempt(g,shift=false){
    if(g.x<0||g.y<0||g.x+g.cols*g.dx>image.width+.5||g.y+g.rows*g.dy>image.height+.5)return
    const token=[g.x,g.y,g.dx*10,g.dy*10].map(v=>Math.round(v*2)).join('/')
    if(seen.has(token))return
    seen.add(token)
    const items=identify(image,g,index)
    const strong=items.filter(r=>r.score>=.77&&r.margin>=.05).length
    const score=items.reduce((sum,r)=>sum+Math.max(0,r.score-.57)*Math.sqrt(r.w*r.h),0)+strong*.06
    if(shift&&strong<=best.strong&&score<best.score+.9)return
    if(!best||best.score<score)best={grid:g,items,score,strong}
  }
  attempt(base)
  if(reuse){
    // 框線吻合仍重新辨識內容，不以道具的辨識分數改動格距。
    if(!best)return null
    best.reused=true
  }else if(!manual){
    if(base.score<.26)return null
    const {x,y,dx,dy,cols,rows}=base
    const d=dx-dy
    if(Math.abs(d)>.035){
      for(const m of [0,.5,1])for(const edge of [0,.5,1]){
        const p=dy+d*m
        attempt({...base,x:x+(dx-p)*cols*edge,y:y+(dy-p)*rows*edge,dx:p,dy:p})
      }
    }
    if(base.rows===11&&best){
      const g=best.grid
      for(const step of [-1,1]){
        const other={...g,y:g.y+step*g.dy}
        if(other.y>=0&&other.y+rows*other.dy<=image.height&&edgeScore(image,other).alignment>=base.score-.18)attempt(other,true)
      }
    }
  }
  if(!best)return null
  if(!base.manual&&best.items.length&&best.strong/best.items.length<.06){
    // 外觀尚未收錄，格線仍有可能完全清楚。保留位置供核對，不以弱候選自動查價。
    const edges=edgeScore(image,best.grid,true,true)
    if(edges.alignment<.34||edges.count<(base.cols+base.rows)*.7||edges.stops<.6)return null
    for(const item of best.items){item.certain=false;item.name=''}
    return best
  }
  // 具有明顯間距、且在同一版面得到其他高相似度命中的重複圖示，才一併送查。
  const repeated=new Map()
  for(const r of best.items){
    if(r.score<.69||r.margin<.10||r.suggestions.length!==1)continue
    const key=r.suggestions[0]
    const group=repeated.get(key)||[]
    group.push(r);repeated.set(key,group)
  }
  for(const [name,group] of repeated){
    if(group.length<2||!group.some(t=>t.score>.73))continue
    for(const t of group){t.name=name;t.certain=true}
  }
  return best
}
