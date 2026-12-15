import {$,button,node,toast} from './ui.mjs'

// 僅在使用者選擇儲存後，把圖片留在此裝置的 IndexedDB。
function storage(game,action,value){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('xingheng.tw.reference',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('cards')
    open.onerror=open.onblocked=()=>reject(Error('請確認瀏覽器允許本機儲存。'))
    open.onsuccess=()=>{
      const db=open.result
      try{
        const tx=db.transaction('cards',action==='get'?'readonly':'readwrite')
        const table=tx.objectStore('cards')
        const req=action==='put'?table.put(value,game):action==='delete'?table.delete(game):table.get(game)
        tx.oncomplete=()=>{db.close();resolve(req.result)}
        tx.onabort=()=>{db.close();reject(Error('儲存失敗，請確認本機可用空間。'))}
      }catch(e){db.close();reject(e)}
    }
  })
}
async function decode(blob){
  if(!blob?.size||blob.size>8*1024*1024)throw Error('請選擇 8 MB 以內的圖片。')
  const h=new Uint8Array(await blob.slice(0,32).arrayBuffer())
  const ascii=new TextDecoder('ascii').decode(h)
  const png=[137,80,78,71,13,10,26,10].every((v,i)=>h[i]===v)
  const jpeg=h[0]===255&&h[1]===216&&h[2]===255
  const webp=ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP'
  if(!png&&!jpeg&&!webp)throw Error('只支援 PNG、JPEG 或 WebP。')
  const buffer=blob.slice(0,blob.size,png?'image/png':jpeg?'image/jpeg':'image/webp')
  let pic
  try{pic=await createImageBitmap(buffer)}catch{throw Error('圖片無法開啟，請另選檔案。')}
  if(pic.width*pic.height>16000000||Math.max(pic.width,pic.height)>8192){
    pic.close();throw Error('圖片超出 1,600 萬畫素或長邊超過 8,192 像素。')
  }
  return {pic,blob:buffer}
}

function draggable(panel,handle){
  let start=null
  const move=(x,y)=>{
    panel.style.right='auto'
    panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,x))+'px'
    panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight,y))+'px'
  }
  handle.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('button'))return
    const rect=panel.getBoundingClientRect()
    start={x:e.clientX-rect.left,y:e.clientY-rect.top}
    handle.setPointerCapture(e.pointerId)
  }
  handle.onpointermove=e=>{if(start&&handle.hasPointerCapture(e.pointerId))move(e.clientX-start.x,e.clientY-start.y)}
  handle.onlostpointercapture=()=>{start=null}
  const resize=new ResizeObserver(()=>{if(!panel.hidden)move(panel.offsetLeft,panel.offsetTop)})
  resize.observe(panel)
  window.addEventListener('resize',()=>{if(!panel.hidden)move(panel.offsetLeft,panel.offsetTop)})
}

function viewer(pic,pin,close){
  const holder=node('div','','photoView')
  const area=node('div','','photoStage'),canvas=node('canvas')
  canvas.width=pic.width;canvas.height=pic.height
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','私用速查圖')
  canvas.getContext('2d').drawImage(pic,0,0)
  area.append(canvas)
  const controls=node('div','','photoBar')
  const label=button('適寬',()=>zoom(1),'link')
  let scale=1
  const zoom=n=>{
    const prev=scale
    scale=Math.max(.5,Math.min(5,Math.round(n*10)/10))
    const x=(area.scrollLeft+area.clientWidth/2)/prev
    const y=(area.scrollTop+area.clientHeight/2)/prev
    canvas.style.width=(scale*100)+'%'
    label.textContent=scale===1?'適寬':Math.round(scale*100)+'%'
    area.scrollLeft=x*scale-area.clientWidth/2
    area.scrollTop=y*scale-area.clientHeight/2
  }
  const handle=node('strong',pin?'速查圖':'拖曳移動')
  controls.append(handle,button('−',()=>zoom(scale-.5),'chip'),label,button('＋',()=>zoom(scale+.5),'chip'))
  controls.querySelectorAll('.chip')[0].setAttribute('aria-label','縮小')
  controls.querySelectorAll('.chip')[1].setAttribute('aria-label','放大')
  controls.append(pin?button('釘選',pin,'chip'):button('收起',close,'link'))
  let pan
  area.onpointerdown=e=>{
    if(e.button!==0||e.pointerType!=='mouse')return
    pan=[e.clientX+area.scrollLeft,e.clientY+area.scrollTop]
    area.setPointerCapture(e.pointerId)
  }
  area.onpointermove=e=>{if(pan&&area.hasPointerCapture(e.pointerId)){area.scrollLeft=pan[0]-e.clientX;area.scrollTop=pan[1]-e.clientY}}
  area.onlostpointercapture=()=>{pan=null}
  holder.append(controls,area)
  return holder
}

export class Reference{
  constructor(state){
    this.state=state
    this.slots=new Map()
    this.panel=$('pinnedGuide')
    this.panel.hidden=true
    this.handle=node('div','','dragPad')
    this.handle.textContent='⠿'
    this.handle.setAttribute('title','拖曳移動')
    this.panel.append(this.handle)
    draggable(this.panel,this.handle)
    this.generation=0
  }
  hide(){
    if(this.panel.hidden)return false
    this.panel.hidden=true
    this.panel.replaceChildren(this.handle)
    return true
  }
  pin(pic){
    $('utility').close()
    this.panel.replaceChildren(this.handle,viewer(pic,null,()=>this.hide()))
    this.panel.hidden=false
  }
  async show(host){
    const {game}=this.state()
    const id=++this.generation
    const stage=node('div','','referenceTool')
    host.append(stage)
    const current=()=>id===this.generation&&stage.isConnected&&this.state().game===game
    let slot=this.slots.get(game)
    if(!slot){
      slot={saved:false}
      this.slots.set(game,slot)
      slot.ready=(async()=>{
        try{
          const blob=await storage(game,'get')
          if(blob){
            slot.saved=true
            Object.assign(slot,await decode(blob),{same:true})
          }
        }catch(e){slot.warning='無法載入已儲存的圖片。可使用本次預覽。'}
      })()
    }
    stage.append(node('small','正在查看本機速查圖…'))
    await slot.ready
    const draw=()=>{
      if(!current())return
      const row=node('div','','flex')
      const file=node('input')
      file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;file.id='guideFile'
      const choose=button(slot.pic?'另選圖片':'匯入圖片',()=>file.click(),'chip')
      file.onchange=async()=>{
        const picked=file.files?.[0]
        if(!picked||slot.busy)return
        slot.busy=true;choose.disabled=true
        try{
          const result=await decode(picked)
          if(!current()){result.pic.close();return}
          this.hide()
          slot.pic?.close()
          Object.assign(slot,result,{same:false,warning:''})
        }catch(e){if(current())toast(e.message)}
        finally{slot.busy=false;draw()}
      }
      row.append(choose,file)
      const modify=async action=>{
        if(slot.busy)return
        slot.busy=true
        try{
          if(action==='delete'){
            if(slot.saved)await storage(game,'delete')
            if(this.state().game===game)this.hide()
            slot.pic?.close()
            Object.assign(slot,{pic:null,blob:null,saved:false,same:false,warning:''})
          }else{
            await storage(game,'put',slot.blob)
            slot.saved=slot.same=true;slot.warning=''
          }
        }catch{if(current())toast('無法更新本機圖片，請檢查儲存空間與權限。')}
        finally{slot.busy=false;draw()}
      }
      const confirm=(text,action)=>{
        row.replaceChildren(button(text,()=>modify(action),'chip'),button('取消',draw,'link'))
      }
      if(slot.pic&&!slot.same)row.append(button('儲存在本機',()=>slot.saved?confirm('確認取代舊圖','put'):modify('put'),'chip'))
      if(slot.pic||slot.saved)row.append(button('移除',()=>confirm('確認移除本次與已存圖片','delete'),'link'))
      stage.replaceChildren(node('p','PoE '+game+' · 每代可保留一張速查圖。匯入後只在本次開啟時顯示，按「儲存在本機」才會保留。圖片不會上傳。'),row)
      if(slot.warning)stage.append(node('small',slot.warning,'wait'))
      if(slot.pic){
        stage.append(viewer(slot.pic,()=>this.pin(slot.pic)),node('small',
          slot.pic.width+' × '+slot.pic.height+'　'+(slot.same?'已儲存在此裝置':slot.saved?'本次預覽 · 尚未取代舊圖':'本次預覽')+'　·　釘選後可拖曳左上角，拉動右下角調整大小。'))
      }else{
        stage.append(node('div','選擇自己的 PNG、JPEG 或 WebP 圖片，檔案上限 8 MB。','guideHint'))
      }
    }
    draw()
  }
}
