import {$,choices,check,clearLog,copyText,go,native,readSetting,record,repo,send,showDialog,store,toast,version} from './ui.mjs'
import {defaults,booleans,keysets,keyLabels,tolerances,buffers,sanitizeOptions,conflict,themeOptions,motionOptions} from './prefs-base.mjs'
export {defaults}
const control=key=>key==='motion'?$('motionMode'):$('opt'+key[0].toUpperCase()+key.slice(1))
let receivePreference
export function localPreference(msg){
  if(msg.type==='closeMode'){
    if(native&&['ask','background','exit'].includes(msg.mode)){
      $('closeMode').value=msg.mode
      $('closeMode').disabled=false
    }
  }else if(msg.type==='bridgeState'){
    $('stopSync').hidden=!msg.active
    $('startSync').textContent=msg.active?'重新開啟設定頁 ↗':'在瀏覽器調整 ↗'
    $('syncState').textContent=msg.error||(msg.active?'連線中。關閉瀏覽器頁面約 90 秒後斷線。':'目前未連線。')
  }else receivePreference?.(msg)
}
export function preferences(){
  const values=sanitizeOptions({motion:store('motion'),...readSetting('settings',{})})
  choices($('optTheme'),themeOptions,values.theme)
  choices($('motionMode'),motionOptions,values.motion)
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
    document.body.dataset.motion=values.motion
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
      (choice==='true'?true:choice==='false'?false:null):keysets[field]&&choice==='off'?'':choice
    if(keysets[field]&&conflict(values,field,value))return
    if(sanitizeOptions({...values,[field]:value})[field]!==value)return
    values[field]=value;apply()
  }
  $('startSync').onclick=()=>send({action:'bridgeOpen'})
  $('stopSync').onclick=()=>send({action:'bridgeStop'})
  $('closeMode').onchange=()=>{if(native)send({action:'closeMode',mode:$('closeMode').value})}
  $('prefs').onclick=()=>showDialog('preferences')
  $('restore').onclick=()=>{Object.assign(values,defaults);store('motion',null);apply();toast('外觀與熱鍵已還原。')}
  $('report').onclick=()=>go(repo+'/issues/new')
  $('copyLog').onclick=()=>copyText($('logText').textContent)
  $('clearLog').onclick=clearLog
  record('啟動')
  if(native)$('updates').textContent='檢查更新'
  $('quickUpdate').onclick=()=>{
    $('prefs').click()
    if(!$('directUpdate').disabled)($('installUpdate').hidden?$('directUpdate'):$('installUpdate')).click()
    $('maintenance').scrollIntoView({block:'start'})
  }
  $('directUpdate').onclick=()=>{
    if(!native||$('directUpdate').disabled)return
    available=''
    updatePhase('checking')
    send({action:'updateNow'})
    $('updateBox').scrollIntoView({block:'nearest'})
  }
  $('uninstall').onclick=()=>{if(native&&!$('uninstall').disabled)send({action:'uninstall'})}
  $('releaseLink').onclick=()=>go(repo+'/releases/latest')
  $('updates').onclick=()=>{
    if(!native){go(repo+'/releases/latest');return}
    if($('updates').disabled)return
    updatePhase('checking')
    send({action:'update'})
    $('updateBox').scrollIntoView({block:'nearest'})
  }
  $('installUpdate').onclick=()=>{
    if(!native||!available||$('installUpdate').hidden)return
    updatePhase('checking')
    send({action:'installUpdate',tag:available})
  }
  $('cancelUpdate').onclick=()=>{ $('cancelUpdate').disabled=true;send({action:'cancelUpdate'}) }
  $('restartUpdated').onclick=()=>{ $('restartUpdated').disabled=true;send({action:'restartUpdated'}) }
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close()
  for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return
    const rect=dialog.getBoundingClientRect()
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close()
  })
  apply(false)
  return values
}
let available=''
const updateMessages={
  checking:'正在向 GitHub 檢查公開版本…',
  current:'目前已是最新版本。',
  available:'可直接下載並安裝新版。舊版、設定和追價資料會保留，完成後再自行重啟。',
  download:'正在下載新版',
  verify:'正在核對下載檔與發行版本…',
  install:'正在安裝至獨立版本資料夾…',
  noRegistration:'新版已安裝，但未能登錄解除安裝資訊。',
  ready:'安裝完成。請先完成目前的操作，再重新啟動新版。',
  noShortcut:'安裝完成，未新增捷徑。可直接重新啟動新版。',
  changed:'發行版本已變動，請重新檢查更新。',
  network:'無法連線或下載中斷，請稍後重試。',
  unverified:'無法驗證發行檔，已停止更新。請核對 GitHub 發行頁。',
  cancelled:'下載已取消，原版本未變動。',
  disk:'無法建立新版資料夾。請檢查寫入權限、可用空間及同名檔案。',
  busy:'請先完成目前的操作，再試一次。',
  restartFailed:'未能啟動新版。請確認安裝檔案完整，或稍後重試。'
}
function updatePhase(phase,percent=0){
  const busy=['checking','download','verify','install'].includes(phase)
  const done=['ready','noShortcut','noRegistration','restartFailed'].includes(phase)
  $('updateBox').hidden=false
  $('updates').disabled=$('directUpdate').disabled=busy||done
  $('uninstall').disabled=busy
  $('updateTarget').textContent='v'+version+(available?' → '+available:'')
  $('updateStatus').textContent=updateMessages[phase]+(phase==='download'?' '+percent+'%':'')
  $('updateProgress').hidden=phase!=='download'
  $('updateProgress').value=percent
  $('installUpdate').hidden=!available||busy||done||phase==='unverified'||phase==='changed'
  $('directUpdate').hidden=!$('installUpdate').hidden||done
  $('cancelUpdate').hidden=phase!=='download'
  if(phase==='checking')$('cancelUpdate').disabled=false
  $('restartUpdated').hidden=!done
  $('restartUpdated').disabled=false
  if(done){
    $('updateBanner').hidden=true
    store('availableRelease',null)
  }
}
export function showVersion(msg){
  if(!native)return
  if(msg.phase){
    if(msg.phase==='checking'&&msg.direct&&/^v\d+\.\d+\.\d+$/.test(msg.tag))available=msg.tag
    if(msg.tag!==available||!Object.hasOwn(updateMessages,msg.phase))return
    updatePhase(msg.phase,msg.percent)
    return
  }
  available=msg.newer&&/^v\d+\.\d+\.\d+$/.test(msg.tag)?msg.tag:''
  if(!msg.error){
    store('availableRelease',available||null)
    $('updateBanner').hidden=true
    if(available)displayRelease(available)
  }
  updatePhase(msg.error?'network':!available?'current':msg.canInstall?'available':'unverified')
}
function displayRelease(tag){
  if(!/^v\d+\.\d+\.\d+$/.test(tag)||store('skipRelease')===tag)return
  const candidate=tag.slice(1).split('.').map(Number),current=version.split('.').map(Number)
  const first=candidate.findIndex((n,i)=>current[i]!==n)
  if(first<0||candidate[first]<current[first])return
  $('updateBanner').hidden=false
  $('updateTag').textContent='有新版本 '+tag
  $('showRelease').onclick=()=>{
    showDialog('preferences')
    if(available!==tag&&!$('updates').disabled)$('updates').click()
    $('updateBox').scrollIntoView({block:'nearest'})
  }
  $('skipRelease').onclick=()=>{store('skipRelease',tag);$('updateBanner').hidden=true}
}
export function checkForNews(prefs){
  if(!native||!prefs.releaseNotice)return
  const last=Number(store('lastReleaseCheck'))||0
  if(Date.now()-last<86400000&&last<=Date.now()){
    displayRelease(store('availableRelease'));return
  }
  store('lastReleaseCheck',String(Date.now()))
  $('updates').disabled=$('directUpdate').disabled=$('uninstall').disabled=true
  send({action:'update'})
}
