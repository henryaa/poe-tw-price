import {keysets,keyLabels,booleans,themeOptions,motionOptions,fontOptions,opacitySteps,tolerances,buffers,conflict} from './prefs-base.mjs'
const secret=location.hash.slice(1)
history.replaceState(null,'','/')
const $=id=>document.getElementById(id)
let active=true,revision=-1,prefs={},busy=false,timer,changing=null
const fields=new Map()
const status=(label,bad=false)=>{$('status').textContent=label;$('status').classList.toggle('warn',bad)}
const show=()=>{
  document.body.dataset.theme=prefs.theme
  for(const [k,el] of fields){
    if(el.type==='checkbox')el.checked=!!prefs[k]
    else el.value=String(prefs[k])
    el.disabled=busy||!active
  }
  $('stop').disabled=!active
}
async function call(path,payload){
  const headers={'X-XH-Key':secret,...payload}
  const response=await fetch(path,{method:payload?'POST':'GET',headers,cache:'no-store',credentials:'omit',redirect:'error'})
  if(!response.ok&&response.status!==409)throw Error()
  return response
}
function end(){
  active=false;clearInterval(timer);show()
  status('連線已結束。需要時請從桌面版重新開啟。',true)
}
async function poll(){
  if(!active||busy)return
  try{
    const state=await (await call('/state')).json()
    if(!active||busy||state.revision<revision)return
    if(changing&&state.revision===revision&&Date.now()-changing.when<=4000)return
    const fresh=state.revision!==revision
    revision=state.revision;prefs=state.values
    if(fresh||changing){
      if(changing&&String(prefs[changing.key])===changing.value){
        status('已套用至星衡桌面版。');changing=null
      }else if(changing&&Date.now()-changing.when>4000){
        changing=null;status('變更未套用，已重新讀取桌面版設定。',true)
      }else if(!changing)status('已連結本機桌面版，變更會直接套用。')
      if(!changing)show()
    }
  }catch{end()}
}
async function change(key,el){
  if(!active||busy)return
  const value=el.type==='checkbox'?String(el.checked):el.value
  const other=keysets[key]&&conflict(prefs,key,value)
  if(other){show();status('與「'+keyLabels[other]+'」重複，請先停用原設定。',true);return}
  busy=true
  for(const field of fields.values())field.disabled=true
  try{
    const res=await call('/change',{'X-XH-Revision':String(revision),'X-XH-Field':key,'X-XH-Value':value||'off'})
    if(res.status===409){revision=-1;status('桌面設定已變更，請重新選取。',true)}
    else{
      changing={key,value,when:Date.now()}
      status('正在套用…')
    }
  }catch{end();return}
  busy=false
  setTimeout(poll,150)
}
function panel(title){
  const section=document.createElement('div'),h=document.createElement('h2')
  section.className='panel';h.textContent=title;section.append(h);$('fields').append(section)
  return (key,label,choices)=>{
    const el=document.createElement(choices?'select':'input')
    const shell=document.createElement('label')
    el.id='sync-'+key;el.disabled=true
    if(choices){
      for(const [value,text] of choices)el.add(new Option(text,value))
      shell.append(label,el)
    }else{
      el.type='checkbox';shell.append(el,label)
    }
    el.onchange=()=>change(key,el)
    fields.set(key,el);section.append(shell)
  }
}
if(location.hostname==='127.0.0.1'&&/^[A-F0-9]{64}$/.test(secret)){
  const basic=panel('外觀和查價')
  basic('theme','版面與配色',themeOptions);basic('font','字級',fontOptions)
  basic('motion','版面動效',motionOptions)
  basic('tolerance','詞綴容差',tolerances.map(n=>[n,n+'%']))
  basic('buffer','台服查價間隔',buffers.map(n=>[n,n?'額外 '+n+' 秒':'依預設間隔']))
  basic('opacity','浮窗透明度',opacitySteps.map(n=>[n,n+'%']))
  for(const name of ['autoGame','overlay','instant','tray'])basic(name,booleans[name])
  const keys=panel('遊戲快捷鍵')
  for(const [name,list] of Object.entries(keysets))keys(name,keyLabels[name],[...list.map(c=>[c,c]),['','停用']])
  $('stop').onclick=async()=>{try{await call('/stop',{})}catch{}finally{end()}}
  timer=setInterval(poll,1300);poll()
}else end()
