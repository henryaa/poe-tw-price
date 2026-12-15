import {$,choices,check,clearLog,copyText,go,native,readSetting,record,repo,send,showDialog,store,toast,version} from './ui.mjs'
export const defaults={quick:'Ctrl+D',locked:'Ctrl+Alt+D',menu:'Shift+Space',scan:'Ctrl+Shift+R',
  autoGame:true,overlay:true,tray:true,instant:true,releaseNotice:false,tolerance:10,theme:'gilded',font:'normal',opacity:100}
const letters=['D','E','F','G','H','J','K','M','P','Q','R','T','U','Y']
const keysets={
  quick:letters.map(l=>'Ctrl+'+l),
  locked:letters.map(l=>'Ctrl+Alt+'+l),
  menu:['Shift+Space','Ctrl+Space','Ctrl+Shift+M','Ctrl+Shift+F'],
  scan:['Ctrl+Shift+R','Ctrl+Shift+D','Ctrl+Shift+T','Ctrl+Shift+P']
}
const booleans={autoGame:'查價時依遊戲視窗自動切換一代與二代',overlay:'使用遊戲內懸浮面板',instant:'已鑑定傳奇、寶石、通貨直接查價',tray:'在系統匣顯示星衡圖示',releaseNotice:'啟動時向 GitHub 檢查新版（每天至多一次，不會自動安裝）'}
const control=key=>$('opt'+key[0].toUpperCase()+key.slice(1))
export function preferences(){
  const values={...defaults,...readSetting('settings',{})}
  document.body.classList.toggle('browser',!native)
  for(const [key,opts] of Object.entries(keysets))choices(control(key),[...opts.map(v=>[v,v]),['','停用']],values[key])
  choices($('optTolerance'),[0,5,10,15,20,25,30,40,50].map(n=>[String(n),n+'%']),String(values.tolerance))
  const flags={}
  for(const [key,title] of Object.entries(booleans)){
    const el=check(title,values[key],v=>{values[key]=v;apply()})
    $('switches').append(el);flags[key]=el.querySelector('input')
  }
  const apply=(save=true)=>{
    for(const key of Object.keys(defaults)){
      if(flags[key]){flags[key].checked=!!values[key];continue}
      const el=control(key)
      if(!Array.from(el.options).some(o=>o.value===String(values[key])))values[key]=defaults[key]
      el.value=String(values[key])
      el.onchange=()=>{values[key]=typeof defaults[key]==='number'?Number(el.value):el.value;apply()}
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
