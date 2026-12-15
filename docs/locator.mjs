import {button,native,node,send} from './ui.mjs'

// 只接受桌面端這次查價發出的代號。重新核對後，開啟權限也只可使用一次。
let serial=0,pending
const visible=job=>job.box.isConnected&&(job.dialog==null||job.dialog.open)&&job.box.closest('dialog')===job.dialog
function finish(job,label='',failed=false){
  clearTimeout(job.timer)
  if(pending===job)pending=null
  job.note.textContent=label
  job.note.classList.toggle('bad',failed)
  job.status.hidden=!label
  job.cancel.hidden=true
  job.trigger.disabled=false
  job.trigger.textContent=job.label
  job.dialog?.removeEventListener('close',job.dismiss)
}
function request(job){
  if(pending!==job||!visible(job)){finish(job);return}
  job.id=++serial
  job.note.textContent='正在確認原掛單、幣別和價格…'
  job.trigger.textContent='核對中'
  job.cancel.hidden=false
  job.status.hidden=false
  job.timer=setTimeout(()=>finish(job,'核對逾時，請稍後重試。',true),43000)
  send({action:'locate',id:job.id,ticket:job.ticket})
}
function open(job){
  if(job!==pending||!visible(job)){finish(job);return}
  clearTimeout(job.timer)
  job.opening=true
  job.trigger.disabled=true
  job.trigger.textContent='正在開啟'
  job.cancel.hidden=true
  job.timer=setTimeout(()=>finish(job,'無法確認是否開啟，請檢查預設瀏覽器。',true),8000)
  send({action:'openLocated',id:job.id,receipt:job.receipt})
}
export function cancelLocation(){
  if(pending&&!pending.opening)finish(pending)
}
export function acceptLocation(msg){
  const job=pending
  if(!job||job.id!==msg.id)return
  if(!visible(job)){finish(job);return}
  if(msg.type==='locationDone'){
    if(job.opening)finish(job,job.total===1?'已核對原掛單並開啟台服交易站，交易前請再確認標價。':
      '核對時原件在第 '+job.position+' 筆，順序可能變動，請確認詞綴與價格。')
    return
  }
  clearTimeout(job.timer)
  if(msg.error){
    if(msg.retry>0&&msg.retry<=5&&!job.retried&&!job.opening){
      job.retried=true
      job.note.textContent='查詢間隔中，'+msg.retry+' 秒後繼續核對。'
      job.timer=setTimeout(()=>request(job),msg.retry*1000+100)
      return
    }
    finish(job,msg.retry?'查詢間隔中，請等 '+msg.retry+' 秒再試。':msg.error,true)
    return
  }
  if(job.opening||!msg.receipt||!(msg.position>0&&msg.position<=msg.total)){
    finish(job,'無法確認原掛單，請重新查價。',true);return
  }
  Object.assign(job,{receipt:msg.receipt,total:msg.total,position:msg.position})
  if(job.total===1){open(job);return}
  job.note.textContent='同一賣家有 '+job.total+' 件符合，原件目前在第 '+job.position+' 筆。請核對物等、詞綴和價格。'
  job.trigger.disabled=false
  job.trigger.textContent='開啟官網核對 ↗'
  job.timer=setTimeout(()=>finish(job,'核對已逾時，請重新定位。',true),30000)
}
export function locator(ticket,compact=false){
  if(!native||typeof ticket!=='string'||!/^[0-9a-f]{32}$/.test(ticket))return null
  const box=node('div','','locateAction'+(compact?' compactLocate':''))
  const label=compact?'定位 ↗':'定位購買 ↗'
  const status=node('div','','locationStatus'),note=node('span')
  status.setAttribute('role','status')
  status.hidden=true
  const cancel=button('取消',()=>{if(pending?.box===box)finish(pending)},'link')
  const trigger=button(label,()=>{
    if(pending?.box===box&&pending.receipt){open(pending);return}
    if(pending)finish(pending)
    note.classList.remove('bad')
    trigger.disabled=true
    const job={box,ticket,trigger,label,note,status,cancel,dialog:box.closest('dialog')}
    job.dismiss=()=>finish(job)
    job.dialog?.addEventListener('close',job.dismiss,{once:true})
    pending=job
    request(job)
  },(compact?'chip':'primary')+' buyButton')
  trigger.title='定位購買。重新核對原掛單後開啟台服官網，交易由你確認。'
  status.append(note,cancel)
  box.append(trigger,status)
  return box
}
