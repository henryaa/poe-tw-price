// 只處理使用者主動擷取的一張靜態圖。沒有滑鼠操作、重複擷取或連線。
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
function valid(image){
  const {data,width:w,height:h}=image
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<60||h<60||w*h>9000000||data?.length!==w*h*4)throw Error('畫面太小或尺寸不正確，請換一張清晰的物品格截圖。')
}

// 累計橫、直兩方向的細金棕色邊線。多格物品會遮住部分分隔線，不能要求每一格都有框。
function projections({width:w,height:h,data:a},left,right,gray){
  const x=new Float32Array(w),y=new Float32Array(h)
  const gap=Math.max(2,Math.min(5,Math.round(h/340)))
  const dx=gap*4,dy=w*dx
  for(let j=gap;j<h-gap;j++){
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

function edgeScore({width:w,height:h,data:a},grid,inspectBorder=false){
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
  for(let r=0;r<=rows;r++){
    const strength=hline(r)
    if(r===0||r===rows)borders.push(strength)
  }
  const result={alignment:score/(cols+rows+2),count}
  if(inspectBorder){
    result.borders=borders
    result.outside=[v(-1),v(cols+1),hline(-1),hline(rows+1)]
  }
  return result
}

export function cropGrid(image,rect,cols=12,rows=10){
  valid(image)
  const {x,y,w,h}=rect
  if(![x,y,w,h,cols,rows].every(Number.isFinite)||![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=16)||x<0||y<0||x+w>image.width+.5||y+h>image.height+.5||
      w/cols<16||h/rows<16||Math.abs((w/cols)/(h/rows)-1)>.13)throw Error('請沿完整物品格的外框框選，並確認欄數和列數。')
  return {x,y,cols,rows,dx:w/cols,dy:h/rows,manual:true}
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
  if(g.manual)g.gray=edgeScore(image,{...g,gray:true}).alignment>edgeScore(image,{...g,gray:false}).alignment
  const edges=edgeScore(image,g,true)
  return {width:image.width,height:image.height,grid:g,edges,rim:rim(image,g)}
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

// 祭祀用金棕色格線。商店的細灰線需要另外比對兩側的亮度差。
function findGrid(image,gray){
  valid(image)
  const {width:w,height:h}=image
  const columns=12,maximum=Math.min(w/columns,h/10)+.65
  if(maximum<16)return null
  const min=Math.max(16,maximum*.28)
  const windows=w>h*1.35?[[0,Math.floor(w*.64)],[0,w]]:[[0,w]]
  let best=null
  for(const [start,end] of windows){
    const [xs,ys]=projections(image,start,end,gray)
    const horizontal=series(xs,columns,min,maximum,h)
    if(!horizontal.length)continue
    for(const rows of (gray ? [11] : [10,12])){
      const vertical=series(ys,rows,min,maximum,Math.min(end-start,h*1.15))
      const candidates=[]
      for(const cx of horizontal)for(const cy of vertical){
        if(Math.abs(cx.p-cy.p)>.72)continue
        const grid={x:cx.origin,y:cy.origin,dx:cx.p,dy:cy.p,cols:columns,rows,gray}
        candidates.push({grid,score:cx.score+cy.score-.15*Math.abs(cx.p-cy.p)})
      }
      candidates.sort((a,b)=>b.score-a.score)
      for(const c of candidates.slice(0,34)){
        const q=edgeScore(image,c.grid)
        if(q.count<Math.ceil((rows+columns)*.58)||q.alignment<.18)continue
        const score=q.alignment+.05*c.score+(rows===12 ? .022:0)
        if(!best||score>best.score)best={...c.grid,score}
      }
    }
    if(best?.score>.35)break
  }
  if(!best)return null
  best.x=clamp(best.x,0,w-1)
  best.y=clamp(best.y,0,h-1)
  best.dx=Math.min((w-best.x)/best.cols,best.dx)
  best.dy=Math.min((h-best.y)/best.rows,best.dy)
  return best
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
export function recognitionIndex(pack){
  if(pack.game!==2||pack.v!==1||!Array.isArray(pack.rows))throw Error('外觀資料版本不符。')
  const groups=new Map()
  for(const [w,h,names,code] of pack.rows){
    if(!(w>=1&&w<=2&&h>=1&&h<=4&&names.length&&code.length===288))continue
    const key=w+'x'+h
    if(!groups.has(key))groups.set(key,{w,h,mask:weights(w,h),entries:[]})
    const group=groups.get(key)
    const values=Int8Array.from(atob(code),v=>v.charCodeAt(0))
    group.entries.push({names,feature:vector(values,values.subarray(pixels),group.mask)})
  }
  return [...groups.values()]
}

// 將整張格子一次縮成規格一致的取樣格。物品跨格時，合併取樣後只比對一次。
function cellsFor(image,grid){
  const {x,y,cols,rows,dx,dy}=grid
  const {width,height,data}=image
  const w=cols*size,h=rows*size,stepX=dx/size,stepY=dy/size
  const plane=new Float32Array(w*h*3)
  const tiles=Array.from({length:rows*cols},(_,i)=>({col:i%cols,row:i/cols|0,lit:0,blue:0,peak:0}))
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
    if(k%size>0&&k%size<11&&j%size>0&&j%size<11){
      const t=tiles[(j/size|0)*cols+(k/size|0)]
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
      const result=bestMatches(sample(plane,stride,tile,group),group)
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
    // 沿用框線，仍重新辨識每一格。內容不可靠時顯示框供使用者核對，不改搜尋其他格子。
    if(!best||!reuse.manual&&best.items.length&&best.strong/best.items.length<.06)return null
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
    if(base.gray&&best){
      const g=best.grid
      for(const step of [-1,1]){
        const other={...g,y:g.y+step*g.dy}
        if(other.y>=0&&other.y+rows*other.dy<=image.height&&edgeScore(image,other).alignment>=base.score-.18)attempt(other,true)
      }
    }
    if(!best||best.items.length>0&&(!best.strong||best.strong/best.items.length<.06))return null
  }
  if(!best)return null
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
