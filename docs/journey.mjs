import {$,button,check,drop,go,labeled,native,node,readSetting,send,showDialog,store,toast} from './ui.mjs'
import {makeTrail,restorePlan,complete,chapter,mark,selectStop,searchStops,nextGem,clockModes,readClock,
  changeClock,displayMs,formatTime,newClock,autoSplit,finishEntry,validHistory,fastest} from './trail.mjs'

const key='poe2.journey.v1'
const times={idle:'尚未開始',running:'計時中',paused:'已暫停',done:'已完成'}
const shortDate=t=>new Date(t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const zoneTitle=stop=>stop.name+(stop.visit>1?' · 折返':'')
const input=(id,value='',length=80)=>{
  const el=node('input');el.id=id;el.value=value;el.maxLength=length;el.autocomplete='off'
  return el
}
const row=(...nodes)=>{const el=node('div','','flex travelActions');el.append(...nodes);return el}
function choose(label,options,current,fn,id=''){
  return labeled(label,drop(id,options,current,fn))
}
function stats(plan,stop){
  const parts=[]
  if(stop.lv)parts.push('區域 '+stop.lv+' 級')
  if(stop.rec)parts.push('建議 '+stop.rec+' 級')
  if(stop.min)parts.push('最低參考 '+stop.min+' 級')
  if(stop.wp)parts.push('有傳送點')
  return parts
}
function stageProgress(stops,p){
  return stops.filter(s=>complete(p,s)).length+' / '+stops.length+' 站'
}
function segmentDiff(n){
  if(n===0)return '持平'
  const m=Math.abs(n)
  return (n<0?'快 ':'慢 ')+(m>=60000?formatTime(m,true):(m/1000).toFixed(2)+' 秒')
}

export class Journey{
  constructor(state,gear){
    this.state=state;this.gear=gear;this.host=$('journeyBody')
    this.view='path';this.hook=0;this.pinned=false;this.connected=false
    this.follow=true;this.levelFollow=false;this.filter='';this.pendingOnly=false
    this.events=Promise.resolve()
    this.gemDrafts=new WeakMap()
    this.host.addEventListener('focusout',()=>setTimeout(()=>this.flushEdit(),0))
    $('travel').onclick=()=>this.open()
    $('pinRoute').onclick=()=>this.pin(!this.pinned)
    $('journey').addEventListener('close',()=>{
      if($('toast').closest('#journey'))document.body.append($('toast'))
      this.flushEdit();this.sync()
    })
    $('routeMiniOpen').onclick=()=>this.open()
    $('routeMiniHide').onclick=()=>this.pin(false)
    document.addEventListener('visibilitychange',()=>{if(this.db)this.tick()})
  }
  get plan(){return this.plans[this.selected]}
  get stop(){return this.db.stops[this.plan.index]}
  async ready(){
    if(!this.loading)this.loading=this.load().catch(()=>{this.loading=null;toast('二代旅程資料無法載入，請重新開啟。');return false})
    return this.loading
  }
  async load(){
    const response=await fetch(new URL('./data/trail.json',import.meta.url))
    if(!response.ok)throw Error()
    this.db=makeTrail(await response.json())
    const data=readSetting(key,{})
    this.plans=Array.isArray(data?.plans)?data.plans.slice(0,8).map(p=>restorePlan(p,this.db)):[]
    if(!this.plans.length)this.plans.push(restorePlan({},this.db))
    this.selected=Number.isInteger(data?.selected)&&this.plans[data.selected]?data.selected:0
    this.clock=readClock(data?.clock);this.history=validHistory(data?.history)
    this.best=fastest([...this.history,...validHistory([data?.best])])
    this.position=['tr','tl','br','bl'].includes(data?.position)?data.position:'tr'
    this.size=[85,100,120].includes(data?.size)?data.size:100
    this.tick();this.sync();return true
  }
  persist(){
    const encoded=JSON.stringify({plans:this.plans,selected:this.selected,clock:this.clock,history:this.history,best:this.best,
      position:this.position,size:this.size})
    store(key,encoded)
    if(store(key)!==encoded)toast('旅程未能儲存，請檢查本機空間。')
  }
  async open(page='path'){
    if(this.state().game!==2||!await this.ready()||this.state().game!==2)return
    this.view=page;this.filter='';this.pendingOnly=false
    this.draw();showDialog('journey')
    $('journey').scrollTop=0;this.sync()
  }
  changeGame(game){
    $('travel').hidden=game!==2
    if(game!==2){
      $('journey').close()
      this.detach()
      if(this.db){
        if(this.clock.status==='running')this.operate('pause')
        this.pin(false)
      }
    }
  }
  detach(){
    if(this.connected||this.connecting)send({action:'logStop'})
    this.hook++;this.connecting=false;this.connected=false
    this.seen=null;this.lastLink=null;this.lastAct=null;this.lastIndex=null;this.pendingIndex=null
    this.linkNote=''
  }
  connect(){
    if(!native||this.connecting)return
    this.connecting=true;this.linkNote='請選擇二代遊戲 logs 資料夾內的 Client.txt。'
    send({action:'logStart',ticket:++this.hook})
    this.draw()
  }
  accept(msg){
    if(msg.type==='travelKey'){
      this.events=this.events.then(async()=>{
        if(this.state().game!==2||!await this.ready()||this.state().game!==2)return
        if(msg.key==='journey'){this.open();return}
        if(msg.key==='next'){this.move(1);return}
        if(msg.key==='prev'){this.move(-1);return}
        if(msg.key==='pinRoute'){this.pin(!this.pinned);return}
        const c=this.clock
        if(msg.key==='pause')this.operate(c.status==='running'?'pause':'start')
        if(msg.key==='split')this.primary()
      }).catch(()=>toast('旅程快捷鍵操作未完成。'))
      return
    }
    if(this.state().game!==2||msg.ticket!==this.hook||!this.db)return
    this.connecting=false
    if(msg.error||msg.stopped){
      this.detach();this.linkNote=msg.error||'已取消選取。'
      this.refresh();return
    }
    this.connected=true
    if(msg.initial||msg.reset){this.lastAct=null;this.lastIndex=null;this.seen=null;this.lastLink=null;this.pendingIndex=null}
    if(msg.initial)this.linkNote=msg.reset?'記錄檔已輪替，等待新的區域。':'已連結，等待新的區域。'
    if(msg.level&&this.levelFollow&&!msg.initial&&msg.level<=100){
      this.plan.level=msg.level
    }
    if(msg.area){
      const {zone,index,hub}=selectStop(this.db,this.plan,msg.area,this.lastIndex)
      this.seen=zone;this.seenAt=msg.at||''
      if(zone){
        const split=autoSplit(this.clock,this.lastAct,zone,msg.initial)
        this.lastAct=msg.initial?null:zone.act
        this.linkNote=(msg.initial?'上次記錄　':'遊戲位置　')+zone.name+(msg.at?'　'+msg.at:'')
        if(zone.i>=0){
          this.lastLink=index;this.lastIndex=index
          if(this.follow&&!msg.initial){
            if(this.editing()&&this.view==='path')this.pendingIndex=index
            else{this.pendingIndex=null;this.plan.index=index;this.filter='';this.pendingOnly=false}
          }
          if(hub)this.linkNote+='　依已勾選的救援進度建議下一站。'
        }else this.linkNote+=zone.town?'　城鎮休整，保留原進度。':'　路線外區域，保留原進度。'
        if(split)this.linkNote+='　已記錄分段。'
      }else this.linkNote='目前區域未收錄，保留原旅程位置。'
      if(!zone||zone.i<0){this.lastLink=null;this.pendingIndex=null}
      if(!zone)this.lastAct=null
    }
    this.persist();this.refresh(true)
  }
  editing(){
    const edit=document.activeElement
    return $('journey').open&&this.host.contains(edit)&&edit.matches('input:not([type=checkbox]),textarea,select')
  }
  flushEdit(){
    if(!this.db||this.editing())return
    if(this.pendingIndex!=null&&this.follow){
      this.plan.index=this.pendingIndex;this.filter='';this.pendingOnly=false
      this.persist();this.sync()
    }
    this.pendingIndex=null
    if(this.pendingDraw&&$('journey').open)this.draw()
  }
  refresh(location=false){
    if($('journey').open){
      if(this.editing()||location&&this.view==='plan'){
        const waiting=this.pendingIndex!=null?'　編輯完成後切換路線。':''
        $('travelSignal').textContent=(this.linkNote||'')+waiting
        this.host.querySelector('.routeTimer')?.replaceWith(this.timerBar())
        if($('travelLevel')&&document.activeElement!==$('travelLevel'))$('travelLevel').value=this.plan.level||''
        this.pendingDraw=this.editing()
      }else this.draw()
    }
    this.sync()
  }
  pin(value){
    this.pinned=value
    if(!value&&native)send({action:'travelCard',enabled:false})
    if(this.db)this.sync()
  }
  describe(){
    const p=this.plan,s=this.stop
    const upcoming=this.db.stops[p.index+1],gem=nextGem(p)
    const action=s.tasks.find((_,i)=>!p.checked.includes(p.index+'.'+i))
    const extra=gem&&p.level>=gem[1]?'計畫　'+gem[0]:p.notes[p.index]||s.bosses.join('、')
    const status=this.connected&&this.seen&&this.seen.name!==s.name?'現處 '+this.seen.name:
      p.level&&s.rec&&p.level<s.rec?'等級 '+p.level+' ／ 建議 '+s.rec:stats(p,s).slice(0,2).join(' · ')
    const title=chapter(s.act)+'　'+zoneTitle(s)
    return {title,status,task:action||'本站已完成',extra:extra||'',next:upcoming?'下一站　'+zoneTitle(upcoming):'路線終點　確認最後分段',clock:clockModes[this.clock.mode]+' · '+times[this.clock.status]}
  }
  sync(){
    if(!this.db)return
    const visible=this.state().game===2
    $('pinRoute').textContent=this.pinned?'取消釘選':'釘選旅程'
    $('pinRoute').setAttribute('aria-pressed',String(this.pinned))
    $('routeMini').hidden=!this.pinned||!visible
    if(this.pinned&&visible){
      const info=this.describe(),c=this.clock
      $('routeMiniOpen').replaceChildren(node('strong',info.title),node('span',info.task),node('small',info.next))
      if(native)send({action:'travelCard',enabled:true,...info,corner:this.position,size:this.size,
        running:c.status==='running',remaining:c.mode==='down',ms:displayMs(c)})
    }
    this.tick()
  }
  tick(){
    clearTimeout(this.timer)
    const c=this.clock
    if(!c)return
    if(c.mode==='down'&&c.status==='running'&&displayMs(c)===0){
      this.operate('finish');return
    }
    const elapsed=displayMs(c)
    if($('routeTime'))$('routeTime').textContent=formatTime(elapsed,true)
    $('routeMiniTime').textContent=c.status==='done'?'已完成':formatTime(elapsed)
    if(c.status==='running')this.timer=setTimeout(()=>this.tick(),$('journey').open?100:950)
  }
  operate(action){
    if(!changeClock(this.clock,action))return
    const record=finishEntry(this.clock,this.plan.name)
    if(record){
      this.history=[record,...this.history].slice(0,40)
      this.best=fastest([...(this.best?[this.best]:[]),record])
      if(this.clock.mode==='down')toast('倒數時間到。')
    }
    this.persist();this.refresh()
  }
  primary(){
    const {status,mode}=this.clock
    if(status==='done')return
    if(status!=='running')this.operate('start')
    else this.operate(mode==='run'?'split':'pause')
  }
  move(delta){
    const index=this.plan.index+delta
    if(!this.db.stops[index])return
    this.jump(index)
  }
  jump(index,manual=true){
    if(!this.db.stops[index])return
    this.pendingIndex=null;this.plan.index=index
    if(manual)this.lastIndex=index
    this.filter='';this.pendingOnly=false;this.view='path'
    this.persist()
    if($('journey').open){this.draw();$('journey').scrollTop=0}
    this.sync()
  }
  draw(){
    const root=this.host
    this.pendingDraw=false
    const nav=node('div','','tabs trailTabs')
    for(const [key,title] of [['path','章節路線'],['plan','流派計畫'],['time','計時紀錄'],['link','連動設定']]){
      const b=button(title,()=>{this.view=key;this.draw();$('journey').scrollTop=0})
      b.setAttribute('aria-pressed',String(this.view===key));nav.append(b)
    }
    const signal=node('div',this.linkNote||'','travelSignal')
    signal.id='travelSignal';signal.setAttribute('role','status')
    root.replaceChildren(nav,this.timerBar(),signal)
    if(this.view==='path')this.path()
    if(this.view==='plan')this.editor()
    if(this.view==='time')this.records()
    if(this.view==='link')this.link()
    this.tick()
  }
  timerBar(){
    const c=this.clock,bar=node('div','','routeTimer')
    const label=node('div'),n=node('strong',formatTime(displayMs(c),true))
    n.id='routeTime'
    const title=clockModes[c.mode]+' · '+times[c.status]+(c.mode==='run'?' · '+c.splits.length+'/6':'')
    label.append(node('small',title),n)
    bar.append(label)
    const buttons=row()
    const reset=button('重設',()=>{
      if(c.status==='done'){this.operate('reset');return}
      buttons.replaceChildren(node('span','放棄本次計時？'),button('確認重設',()=>this.operate('reset'),'chip bad'),button('取消',()=>this.draw(),'link'))
    },'link')
    if(c.status!=='done'){
      const text=c.status==='running'?c.mode==='run'?c.splits.length===5?'完成第六章':'記錄分段':'暫停':c.status==='paused'?'繼續':'開始計時'
      const b=button(text,()=>this.primary(),'primary');b.id='clockMain'
      buttons.append(b)
      if(c.mode==='run'&&c.status==='running')buttons.append(button('暫停',()=>this.operate('pause'),'chip'))
      if(c.mode==='watch'&&c.status==='running')buttons.append(button('完成',()=>this.operate('finish'),'chip'))
      if(c.mode==='run'&&c.splits.length)buttons.append(button('撤銷分段',()=>this.operate('undo'),'link'))
    }
    if(c.status!=='idle')buttons.append(reset)
    if(c.status==='done')bar.classList.add('finished')
    bar.append(buttons);return bar
  }
  path(){
    const p=this.plan,s=this.stop
    const strip=node('div','','travelChapters')
    for(const [index,stops] of this.db.acts.entries()){
      const b=button('',()=>this.jump((stops.find(r=>!complete(p,r))||stops[0]).i))
      b.append(node('strong',chapter(index+1)),node('small',stageProgress(stops,p)))
      b.setAttribute('aria-pressed',String(s.act===index+1));strip.append(b)
    }
    const body=node('div','','travelColumns'),card=node('article','','routeCard')
    const step=node('div',p.name+'　·　'+chapter(s.act)+'　'+s.order+' / '+s.size,'routeKicker')
    const name=node('h3',zoneTitle(s));name.id='currentArea'
    const badges=node('div','','tagList routeTags')
    for(const tag of stats(p,s))badges.append(node('span',tag))
    if(p.level)badges.append(node('span','角色 '+p.level+' 級',s.rec&&p.level<s.rec?'bad':'good'))
    card.append(step,name,badges)
    if(s.bosses.length)card.append(node('p','頭目　'+s.bosses.join('、'),'routeBoss'))
    const list=node('div','','trailTasks')
    s.tasks.forEach((text,n)=>{
      const id=s.i+'.'+n
      list.append(check(text,p.checked.includes(id),v=>{
        p.checked=v?[...new Set([...p.checked,id])]:p.checked.filter(k=>k!==id)
        this.persist();this.draw();this.sync()
      }))
    })
    card.append(list)
    const gem=nextGem(p)
    if(gem)card.append(node('small','預計 '+gem[1]+' 級　'+gem[0]+(gem[2]?' · '+gem[2]:''),'routeGem'))
    const memo=input('routeNote',p.notes[p.index]||'',320)
    memo.placeholder='本站備忘，例如回城整理要帶的寶石'
    const at=p.index
    memo.oninput=()=>{p.notes[at]=memo.value;this.persist()}
    memo.onblur=()=>this.sync()
    card.append(labeled('私人備忘',memo))
    const next=this.db.stops[s.i+1]
    const btn=button(next?'完成並前往':'完成本章路線',()=>{
      mark(p,s,true);this.jump(next?.i??p.index)
    },'primary')
    const prev=button('上一站',()=>this.move(-1),'chip');prev.disabled=!p.index
    const skip=button('下一站',()=>this.move(1),'chip');skip.disabled=!next
    card.append(node('div',next?'下一站　'+zoneTitle(next):'已到最後一站。計時請手動記錄最後一段。','routeNext'),row(prev,btn,skip))
    const rail=node('div','','routeRail')
    const query=input('routeSearch',this.filter)
    query.placeholder='搜尋區域、頭目、任務或備忘'
    query.setAttribute('aria-label','搜尋旅程')
    const results=node('div','','routeList')
    const populate=()=>{
      results.replaceChildren()
      const options=searchStops(this.db,this.filter,s.act,this.pendingOnly,p)
      for(const v of options){
        const active=v.i===s.i
        const b=button('',()=>this.jump(v.i),'station')
        b.append(node('small',complete(p,v)?'✓':String(v.order).padStart(2,'0')),
          node('span',zoneTitle(v)),node('small',this.filter?chapter(v.act):v.lv?'Lv. '+v.lv:''))
        b.setAttribute('aria-current',String(active));results.append(b)
      }
      if(!options.length)results.append(node('small',this.filter?'沒有符合的區域。':'這一章都已勾選。'))
      const hit=results.querySelector('[aria-current=true]')
      if(hit&&!this.filter)requestAnimationFrame(()=>{if(hit.isConnected)results.scrollTop=hit.offsetTop-results.offsetTop-75})
    }
    query.oninput=()=>{this.filter=query.value;populate()}
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)results.querySelector('button')?.click()}
    rail.append(query,row(check('只看未完成',this.pendingOnly,v=>{this.pendingOnly=v;populate()}),
      button('章節資料 ↗',()=>go('https://poe2db.tw/tw/Act_'+s.act),'link')),results)
    populate();body.append(card,rail)
    this.host.append(strip,body)
    const status=row(node('small','目前計畫　'+stageProgress(this.db.stops,p)+'　·　勾選由你確認，切換位置不會自動完成任務。'))
    if(this.lastLink!=null)status.append(button('跳到記錄位置',()=>this.jump(this.lastLink),'chip'))
    this.host.append(status)
  }

  editor(){
    const p=this.plan,plans=this.plans
    const active=['running','paused'].includes(this.clock.status)
    const swap=id=>{
      if(active){toast('請先完成或重設本次計時。');this.draw();return}
      if(this.connected||this.connecting)this.detach()
      this.lastIndex=null;this.selected=id;this.filter='';this.persist();this.draw();this.sync()
    }
    const choices=choose('本機計畫',plans.map((v,i)=>[String(i),v.name]),String(this.selected),v=>swap(Number(v)),'travelPlan')
    const add=button('新增計畫',()=>{
      if(plans.length>=8){toast('最多可保留八份計畫。');return}
      plans.push(restorePlan({name:'新旅程 '+(plans.length+1)},this.db));swap(plans.length-1)
    },'chip')
    const remove=button('移除計畫',()=>{
      remove.replaceWith(button('確定移除此計畫與進度',()=>{plans.splice(this.selected,1);swap(0)},'chip bad'),button('取消',()=>this.draw(),'link'))
    },'link')
    add.disabled=active;remove.disabled=active||plans.length===1;choices.querySelector('select').disabled=active
    const label=input('trailName',p.name,30)
    label.onchange=()=>{
      const title=label.value.trim()
      if(!title||plans.some(x=>x!==p&&x.name===title)){label.value=p.name;toast('請使用未重複的計畫名稱。');return}
      p.name=title;this.persist();this.sync();$('travelPlan').selectedOptions[0].textContent=title
    }
    const setJob=choose('職業',[['','尚未指定'],...this.db.classes.map(s=>[s,s])],p.job,v=>{p.job=v;this.persist()},'trailJob')
    const level=input('travelLevel',p.level||'')
    level.type='number';level.min='1';level.max='100';level.placeholder='未填'
    level.onchange=()=>{
      const n=Number(level.value)
      if(level.value&&(!Number.isInteger(n)||n<1||n>100)){level.value=p.level||'';toast('角色等級需為 1 到 100。');return}
      p.level=n;this.persist();this.sync()
    }
    const fields=node('div','','planFields')
    fields.append(labeled('計畫名稱',label),setJob,labeled('角色等級',level))
    const header=node('div','','planSelect')
    header.append(choices,add,remove)
    this.host.append(header,fields,node('small',active?'計時中會鎖定目前計畫，結束後才能切換。':'每份計畫分別記錄所在區域、任務、備忘及寶石。切換計畫會中斷遊戲記錄連結。'))
    const role=this.gear.profile
    if(role?.level)this.host.append(row(button('帶入現有角色等級 '+role.level,()=>{
      p.level=role.level;this.persist();this.draw();this.sync()
    },'chip'),node('small','取自目前套用的角色快照，請核對更新時間。')))
    const zone=node('div','','routeCard planGems')
    zone.append(node('h3','寶石升級清單'),node('small','從本機資料選擇技能和輔助寶石，自訂打算更換的角色等級。'))
    const draft=this.gemDrafts.get(p)
    const find=input('gemFind',draft?.search||'',60)
    find.placeholder='輸入寶石名稱'
    const choice=node('select');choice.id='gemChoice'
    const sync=()=>{
      choice.replaceChildren()
      const hits=this.db.gems.filter(g=>g[0].includes(find.value.trim()))
      for(const [name,,support] of hits.slice(0,60))choice.add(new Option(name+' · '+(support?'輔助':'技能'),name))
      if(!hits.length)choice.add(new Option('查無寶石',''))
    }
    find.oninput=sync;sync()
    if(draft?.gem&&[...choice.options].some(o=>o.value===draft.gem))choice.value=draft.gem
    const when=input('gemAt',draft?.at??(p.level||1))
    when.type='number';when.min=1;when.max=100
    const reason=input('gemMemo',draft?.memo||'',55);reason.placeholder='連線、觸發條件或裝備需求'
    const keep=()=>this.gemDrafts.set(p,{search:find.value,gem:choice.value,at:when.value,memo:reason.value})
    for(const field of [find,choice,when,reason])field.addEventListener('input',keep)
    const form=node('div','','planFields')
    form.append(labeled('搜尋寶石',find),labeled('選擇寶石',choice),labeled('預計等級',when))
    const save=button('加入計畫',()=>{
      const n=Number(when.value),gem=choice.value
      if(!gem||!Number.isInteger(n)||n<1||n>100){toast('請選寶石並填寫 1 至 100 的預計等級。');return}
      if(p.gems.length>=40){toast('每份計畫最多四十筆。');return}
      if(p.gems.some(g=>g[0]===gem&&g[1]===n)){toast('此等級已有相同寶石。');return}
      this.gemDrafts.delete(p)
      p.gems.push([gem,n,reason.value.trim(),false]);p.gems.sort((a,b)=>a[1]-b[1])
      this.persist();this.draw();this.sync()
    },'chip')
    zone.append(form,labeled('寶石備註',reason),row(save,node('small',p.gems.filter(g=>g[3]).length+' / '+p.gems.length+' 項已完成')))
    for(const [i,g] of p.gems.entries()){
      const item=row(check(g[1]+' 級　'+g[0]+(g[2]?'　·　'+g[2]:''),g[3],v=>{g[3]=v;this.persist();this.draw();this.sync()}),
        button('移除',()=>{p.gems.splice(i,1);this.persist();this.draw();this.sync()},'link'))
      if(p.level>=g[1]&&!g[3])item.classList.add('dueGem')
      zone.append(item)
    }
    this.host.append(zone)
  }
  records(){
    const c=this.clock
    const modes=row()
    for(const [mode,title] of Object.entries(clockModes)){
      const b=button(title,()=>{
        this.clock={...newClock(mode,c.duration),automatic:c.automatic}
        this.persist();this.draw();this.sync()
      },'chip')
      b.setAttribute('aria-pressed',String(c.mode===mode))
      b.disabled=c.status!=='idle'&&c.status!=='done'
      modes.append(b)
    }
    this.host.append(modes)
    if(c.mode==='down'){
      const sec=input('duration',c.duration/1000)
      sec.type='number';sec.min='1';sec.max='86400';sec.disabled=c.status!=='idle'
      sec.onchange=()=>{
        const n=Number(sec.value)
        if(!Number.isInteger(n)||n<1||n>86400){sec.value=c.duration/1000;toast('可設定 1 到 86400 秒。');return}
        c.duration=n*1000;this.persist();this.sync()
      }
      this.host.append(labeled('倒數秒數　·　時間到會在旅程卡上顯示完成',sec))
    }
    if(c.mode==='run'){
      const rows=node('div','','travelTable')
      const add=(cells,sign='')=>{
        const r=node('div')
        cells.forEach((s,i)=>r.append(node('span',s,i===cells.length-1?sign:'')));rows.append(r)
      }
      const compare=this.history.find(r=>r.mode==='run'&&r.at===this.compareAt)||this.best
      add(['章節','本章用時','累計',this.compareAt&&compare?.at===this.compareAt?'與選取紀錄比':'與最佳比'])
      for(let i=0;i<6;i++){
        const n=c.splits[i],base=compare?.splits[i],delta=n-base
        add([chapter(i+1),n!=null?formatTime(n-(c.splits[i-1]||0),true):'—',n!=null?formatTime(n,true):'—',Number.isFinite(delta)?segmentDiff(delta):'—'],delta<0?'good':delta>0?'bad':'')
      }
      this.host.append(rows)
      if(native)this.host.append(check('連結記錄後，進入下一章起始區自動分段',c.automatic,v=>{c.automatic=v;this.persist()}))
      this.host.append(node('small','第一章起跑，逐章記錄共六段。重讀舊記錄、回城、跳章或手動切換地圖都不會自動分段。最後一段請在通關時手動完成。'))
      if(this.best)this.host.append(row(node('strong','個人最佳　'+formatTime(this.best.duration,true),'routeKicker'),node('small',this.best.name+' · '+shortDate(this.best.at)),
        this.compareAt?button('改與最佳比較',()=>{this.compareAt=null;this.draw()},'link'):node('span')))
    }
    this.host.append(node('h3','完成紀錄 · '+this.history.length+' / 40'),node('small','所有計畫共用成績。只有跑完六段才會刷新個人最佳。重設進行中的計時會放棄該次紀錄。'))
    for(const r of this.history){
      const line=row(node('small',shortDate(r.at)+'　'+r.name),node('span',clockModes[r.mode]),node('strong',formatTime(r.duration,true)))
      if(r.mode==='run'){
        const btn=button(this.compareAt===r.at?'比較中':'作為比較',()=>{
          if(!['idle','done'].includes(c.status)&&c.mode!=='run'){toast('請先結束目前計時。');return}
          this.compareAt=r.at;if(c.mode!=='run')this.clock=newClock('run',c.duration)
          this.persist();this.draw();this.sync()
        },'link')
        line.append(btn)
      }
      const entry=node('details','','routeRecord')
      const summary=node('summary');summary.textContent=shortDate(r.at)+'　'+r.name+' · '+clockModes[r.mode]+'　'+formatTime(r.duration,true)
      entry.append(summary)
      if(r.mode==='run'){
        entry.append(node('small',r.splits.map((n,i)=>chapter(i+1)+' '+formatTime(n-(r.splits[i-1]||0),true)).join('　')))
        entry.append(line.querySelector('button'))
      }
      const remove=button('刪除',()=>remove.replaceWith(button('確認刪除此筆',()=>{
        this.history=this.history.filter(x=>x!==r)
        if(this.best?.at===r.at)this.best=fastest(this.history)
        if(this.compareAt===r.at)this.compareAt=null
        this.persist();this.draw()
      },'chip bad'),button('取消',()=>this.draw(),'link')),'link')
      entry.append(remove);this.host.append(entry)
    }
  }

link(){
    const box=node('div','','routeCard travelSettings')
    box.append(node('h3','遊戲位置與分段'))
    if(native){
      box.append(node('p','選取二代遊戲 logs 資料夾的 Client.txt。星衡只在本機比對區域與升級事件，不傳送聊天、角色名稱或檔案路徑。關閉程式、切換版本或中斷連結後停止讀取。'),
        node('small','剛連結時只顯示最後一筆位置，不改動進度。之後依新進區域切換。章節任務仍由你勾選。多人共用此記錄檔時，請留意切換角色造成等級變化。'))
      const b=button(this.connected?'中斷記錄連結':this.connecting?'等待選取…':'連結 Client.txt',()=>{
        if(this.connected){this.detach();this.refresh()}
        else this.connect()
      },this.connected?'chip':'primary')
      b.disabled=this.connecting
      const line=row(b)
      if(this.lastLink!=null)line.append(button('跳到記錄位置',()=>this.jump(this.lastLink),'chip'))
      box.append(line,check('跟隨新進入的劇情區域',this.follow,v=>{this.follow=v}),
        check('依新出現的升級訊息更新本計畫等級',this.levelFollow,v=>{this.levelFollow=v}),
        check('章節分段模式下，從下一章起始區自動記一段',this.clock.automatic,v=>{this.clock.automatic=v;this.persist()}))
      const h=this.state().prefs
      box.append(node('h3','遊戲內旅程卡'),node('p','釘選後只有在二代遊戲位於前景時，才會顯示不攔截滑鼠的旅程卡。建議使用視窗化或無邊框模式。'))
      const form=node('div','','pair')
      form.append(choose('位置',[['tr','右上角'],['tl','左上角'],['br','右下角'],['bl','左下角']],this.position,v=>{this.position=v;this.persist();this.sync()}),
        choose('大小',[['85','85%'],['100','100%'],['120','120%']],String(this.size),v=>{this.size=+v;this.persist();this.sync()}))
      box.append(form,node('small',[['開啟','journey'],['釘選','pinRoute'],['分段','split'],['暫停','pause'],['上一站','prev'],['下一站','next']].map(([title,k])=>title+' '+(h[k]||'停用')).join('　')))
    }else box.append(node('p','網頁版可手動選擇所在區域與記錄分段。遊戲記錄連動、遊戲內旅程卡及快捷鍵在 Windows 版提供。'))
    box.append(node('small','資料版本　'+this.db.version+' · 區域資料取自 v0.6.9，另參考編年史。任務及建議等級請以台服遊戲為準。'),
      row(button('編年史章節資料 ↗',()=>go('https://poe2db.tw/tw/Act_'+this.stop.act),'link')))
    this.host.append(box)
  }
}
