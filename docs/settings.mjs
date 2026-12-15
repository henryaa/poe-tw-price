import {$,choices,check,clearLog,copyText,go,native,readSetting,record,repo,send,showDialog,store,toast,version} from './ui.mjs'
import {defaults,booleans,keysets,keyLabels,tolerances,buffers,sanitizeOptions,conflict} from './prefs-base.mjs'
export {defaults}
const control=key=>$('opt'+key[0].toUpperCase()+key.slice(1))
let receivePreference
export function localPreference(msg){
  if(msg.type==='bridgeState'){
    $('stopSync').hidden=!msg.active
    $('startSync').textContent=msg.active?'重新開啟設定頁 ↗':'在瀏覽器調整 ↗'
    $('syncState').textContent=msg.error||(msg.active?'連線中。關閉瀏覽器頁面約 90 秒後斷線。':'目前未連線。')
  }else receivePreference?.(msg)
}
export function preferences(){
  const values=sanitizeOptions(readSetting('settings',{}))
  document.body.classList.toggle('browser',!native)
  for(const [key,opts] of Object.entries(keysets))choices(control(key),[...opts.map(v=>[v,v]),['','停用']],values[key])
  choices($('optTolerance'),tolerances.map(n=>[String(n),n+'%']),String(values.tolerance))
  choices($('optBuffer'),buffers.map(n=>[String(n),n?'額外 '+n+' 秒':'依預設間隔']),String(values.buffer))
  const flags={}
  for(const [key,title] of Object.entries(booleans)){
    const el=check(title,values[key],v=>{values[key]=v;apply()})
    $('switches').append(el);flags[key]=el.querySelector('input');flags[key].id='flag-'+key
  }
  const apply=(save=true)=>{
    for(const key of Object.keys(defaults)){
      if(flags[key]){flags[key].checked=!!values[key];continue}
      const el=control(key)
      if(!Array.from(el.options).some(o=>o.value===String(values[key])))values[key]=defaults[key]
      el.value=String(values[key])
      el.onchange=()=>{
        const other=keysets[key]&&conflict(values,key,el.value)
        if(other){el.value=values[key];toast('這組按鍵已用於「'+keyLabels[other]+'」。請先停用或改用別組。');return}
        values[key]=typeof defaults[key]==='number'?Number(el.value):el.value
        apply()
      }
    }
    $('keys').textContent='快查 '+(values.quick||'停用')+'　鎖定 '+(values.locked||'停用')+'　Esc 收起'
    document.body.dataset.theme=values.theme
    document.documentElement.dataset.skin=values.theme
    document.body.dataset.font=values.font
    if(save){
      store('settings',JSON.stringify(values))
      send({action:'configure',options:values})
    }
  }
  receivePreference=({field,choice})=>{
    if(typeof choice!=='string'||!Object.hasOwn(defaults,field)||['reuseRegion','releaseNotice'].includes(field))return
    const value=typeof defaults[field]==='number'?Number(choice):typeof defaults[field]==='boolean'?
      (choice==='true'?true:choice==='false'?false:null):choice==='off'?'':choice
    if(keysets[field]&&conflict(values,field,value))return
    if(sanitizeOptions({...values,[field]:value})[field]!==value)return
    values[field]=value;apply()
  }
  $('startSync').onclick=()=>send({action:'bridgeOpen'})
  $('stopSync').onclick=()=>send({action:'bridgeStop'})
  $('prefs').onclick=()=>showDialog('preferences')
  $('restore').onclick=()=>{Object.assign(values,defaults);apply();toast('外觀與熱鍵已還原。')}
  $('report').onclick=()=>go(repo+'/issues/new')
  $('copyLog').onclick=()=>copyText($('logText').textContent)
  $('clearLog').onclick=clearLog
  record('啟動')
  $('updates').onclick=()=>{
    if(!native){go(repo+'/releases/latest');return}
    $('updateStatus').textContent='正在向 GitHub 檢查公開版本…'
    $('updates').disabled=true
    send({action:'update'})
  }
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close()
  for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return
    const rect=dialog.getBoundingClientRect()
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close()
  })
  apply(false)
  return values
}
export function showVersion(msg){
  $('updates').disabled=false
  if(msg.newer){
    store('availableRelease',msg.tag)
    displayRelease(msg.tag)
  }else if(!msg.error){store('availableRelease',null);$('updateBanner').hidden=true}
  const label=$('updateStatus')
  label.textContent=msg.error?'暫時無法確認版本。':msg.newer?'新版 '+msg.tag+' 已發布。':'目前使用 v'+version+'，沒有較新版本。'
  const link=document.createElement('button')
  link.className='link';link.textContent='前往 GitHub 發行頁 ↗';link.onclick=()=>go(repo+'/releases/latest')
  label.append(link)
}
function displayRelease(tag){
  if(!/^v\d+\.\d+\.\d+$/.test(tag)||store('skipRelease')===tag)return
  const candidate=tag.slice(1).split('.').map(Number),current=version.split('.').map(Number)
  const first=candidate.findIndex((n,i)=>current[i]!==n)
  if(first<0||candidate[first]<current[first])return
  $('updateBanner').hidden=false
  $('updateTag').textContent='有新版本 '+tag
  $('showRelease').onclick=()=>go(repo+'/releases/latest')
  $('skipRelease').onclick=()=>{store('skipRelease',tag);$('updateBanner').hidden=true}
}
export function checkForNews(prefs){
  if(!native||!prefs.releaseNotice)return
  const last=Number(store('lastReleaseCheck'))||0
  if(Date.now()-last<86400000&&last<=Date.now()){
    displayRelease(store('availableRelease'));return
  }
  store('lastReleaseCheck',String(Date.now()))
  send({action:'update'})
}
