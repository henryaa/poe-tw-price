import {$,node,native,send} from './ui.mjs'
import {english} from './locale.mjs'
import {international} from './realm.mjs'

export function connection(state){
  if(!native)return ()=>{}
  const area=$('networkCheck'),run=$('networkRun'),cancel=$('networkStop'),output=$('networkReport')
  const tr=(tw,en)=>english?en:tw
  let ticket=0,active=false,last=null,until=0,timer=0
  const flag=v=>v==null?'—':v?tr('開','On'):tr('關','Off')
  const ms=n=>n>=0?n+' ms':'—'
  const labels={
    pending:['檢查中，最多等待 12 秒','Checking for up to 12 seconds'],
    busy:['前次檢查結束中','Finishing previous check'],
    ok:['官方首頁可連線，交易服務仍以實際查詢為準。','Official homepage reached. Trade availability may differ.'],
    http:['官方網站已回應，未跟隨轉址或驗證。','Response received. Redirects and challenges were not followed.'],
    wait:['冷卻中，未送出請求。','Cooling down. No request sent.'],
    limited:['已限流，請稍後再試。','Rate limited. Please wait.'],
    dns:['無法解析官方網域，請檢查網路連線。','DNS lookup failed. Check your connection.'],
    routing:['無法判定系統代理路徑，已停止。','Could not resolve the system proxy route. Stopped.'],
    failed:['連線失敗，請檢查系統代理或網路。','Connection failed. Check your system proxy or network.'],
    cancelled:['已取消','Cancelled'],timeout:['等候逾時，未自動重試。','Timed out. No automatic retry.']
  }
  function tick(){
    clearTimeout(timer)
    const sec=Math.ceil((until-Date.now())/1000)
    run.disabled=active||sec>0
    run.textContent=sec>0?tr('稍候 ','Wait ')+sec+' s':tr('檢查連線','Check connection')
    cancel.hidden=!active
    if(sec>0)timer=setTimeout(tick,500)
  }
  function draw(){
    tick()
    const r=last
    output.replaceChildren()
    const host=international?(state().game===2?'pathofexile2.com':'www.pathofexile.com'):'pathofexile.tw'
    output.append(node('strong',host))
    if(!r)return
    output.append(node('p',tr(...(labels[r.status]||labels.failed))))
    if(['pending','busy','wait','cancelled'].includes(r.status))return
    const row=(name,value)=>{const d=node('div');d.append(node('span',name),node('b',value));output.append(d)}
    row(tr('自動偵測 / PAC / 手動','Auto / PAC / Manual'),[r.autoDetect,r.pac,r.manual].map(flag).join(' / '))
    row(tr('系統選擇的路徑','System route'),r.route==='proxy'?tr('代理伺服器','Proxy'):r.route==='direct'?tr('官方直連','Direct'):'—')
    row('DNS · IPv4 / IPv6',r.v4>=0?ms(r.dns)+' · '+r.v4+' / '+r.v6:r.route==='proxy'?tr('依代理設定，未另查','Via proxy, not probed'):'—')
    row(tr('HTTP 狀態 / 耗時','HTTP status / time'),(r.code||'—')+' / '+ms(r.elapsed))
    if(r.route==='proxy')output.append(node('small',tr('依系統設定使用代理，未另測直連。','Using the system proxy. No direct request made.')))
    if(r.route==='direct')output.append(node('small',tr('系統選擇直連，未另測代理。','Windows chose a direct route. No proxy request made.')))
  }
  run.onclick=()=>{
    if(active||until>Date.now())return
    last={status:'pending'};active=true;draw()
    send({action:'diagnose',ticket:++ticket})
  }
  cancel.onclick=()=>{
    if(!active)return
    if(cancel.disabled)return
    cancel.disabled=true;send({action:'cancelDiagnosis'})
  }
  $('preferences').addEventListener('close',()=>{if(active)cancel.click()})
  area.addEventListener('toggle',()=>{if(area.open)draw();else if(active)cancel.click()})
  const receive=msg=>{
    if(!msg){last=null;if(active)cancel.click();if(area.open)draw();return}
    if(msg.ticket!==ticket)return
    active=false;cancel.disabled=false
    last=msg.report
    if(last.host&&last.host!==(international?(state().game===2?'pathofexile2.com':'www.pathofexile.com'):'pathofexile.tw'))last=null
    until=Date.now()+1000*(last?.retry||0)
    draw()
  }
  receive.refresh=draw
  return receive
}
