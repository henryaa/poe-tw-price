// 浮窗沿用同一份 WebView。快查與鎖定模式皆可拖曳，禁止將移動事件帶到下一個視窗。
const handles='[data-resize],body > header,dialog[open] > .heading,dialog[open] > .boardHead'
const controls='button,input,select,textarea,label,a,summary,[contenteditable],[role=button],#morePanel'

export function bindOverlayDrag(send){
  for(const edge of ['n','ne','e','s','sw','w','nw']){
    const grip=document.getElementById('overlayResize').cloneNode(false)
    grip.removeAttribute('id')
    grip.dataset.resize=edge
    document.body.append(grip)
  }
  let session=null,drag=null,frame=0
  const post=phase=>send({action:'dragOverlay',session,phase,dx:drag.dx,dy:drag.dy})
  const finish=(commit=false)=>{
    if(!drag)return
    cancelAnimationFrame(frame);frame=0
    const {handle,id,moved}=drag
    if(moved)post(commit?'end':'cancel')
    drag=null
    document.body.classList.remove('movingOverlay','sizingOverlay')
    delete document.body.dataset.sizing
    if(handle.hasPointerCapture(id))handle.releasePointerCapture(id)
  }
  function position(e){
    // clientX 會隨視窗移動，必須使用固定的螢幕座標。
    const dx=Math.round(e.screenX-drag.x),dy=Math.round(e.screenY-drag.y)
    if(!drag.moved&&Math.max(Math.abs(dx),Math.abs(dy))<3)return false
    if(!drag.moved){
      drag.moved=true
      const resize=drag.handle.dataset.resize
      if(resize)document.body.dataset.sizing=resize
      document.body.classList.add(resize?'sizingOverlay':'movingOverlay')
      post(!resize?'start':resize==='se'?'resize':'resize-'+resize)
    }
    drag.dx=dx;drag.dy=dy
    return true
  }
  document.addEventListener('pointerdown',e=>{
    if(session===null||drag||!e.isPrimary||e.button!==0||e.target.closest(controls))return
    const handle=e.target.closest(handles)
    if(!handle||!document.body.classList.contains('overlay'))return
    if(handle.matches('header,[data-resize]')&&document.querySelector('dialog[open]'))return
    e.preventDefault()
    handle.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,handle,x:e.screenX,y:e.screenY,dx:0,dy:0,moved:false}
  })
  document.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return
    if(!(e.buttons&1)){finish();return}
    if(position(e)&&!frame)frame=requestAnimationFrame(()=>{
      frame=0
      if(drag)post('move')
    })
  })
  document.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.id)return
    position(e);finish(true)
  })
  for(const type of ['lostpointercapture','pointercancel']){
    document.addEventListener(type,e=>{if(drag?.id===e.pointerId)finish()})
  }
  window.addEventListener('blur',()=>finish())
  document.addEventListener('close',e=>{if(drag&&e.target.contains(drag.handle))finish()},true)
  return msg=>{
    finish()
    session=msg.open&&Number.isInteger(msg.moveSession)?msg.moveSession:null
    document.body.classList.toggle('canMoveOverlay',session!==null)
    const brand=document.querySelector('.brand')
    brand.title=session===null?'星衡 · 流亡黯道台服查價器':'拖曳頂端移動，拉四邊或四角調整大小'
  }
}
