import {international} from './realm.mjs'
import {$,button,drop,labeled,native,node,gradeTag,readSetting,send,go,showDialog,store,toast} from './ui.mjs'
import {gradeGroups,rankNumbers} from './tiers.mjs'
import {locator} from './locator.mjs'
import {gemOptions,prepareBuild,engineSummary,officialPob} from './pob.mjs'
import {RoleBook} from './role-ui.mjs'
import {slotLabel,slotNames} from './profiles.mjs'
import {loadEquipment,gearFromText,gearFromListing,compatible,chooseSlot,compareEquipment,briefMath,simulate,visibleStats,elements,round} from './equipment.mjs'

const fmt=n=>n==null?'—':n.toLocaleString('zh-TW',{maximumFractionDigits:3})
const signed=n=>n==null?'—':(n>0?'+':'')+fmt(n)
const signClass=r=>!r.diff?'':(r.smaller?r.diff<0:r.diff>0)?'positive':'negative'
const labelDiff=r=>r.diff===0?'持平':signed(r.diff)+(r.diff==null?'':r.unit==='%'?' 百分點':r.unit)
const ratio=r=>r.pct!=null&&r.diff!==0?'（'+signed(r.pct)+'%）':''
const topKeys=['dps','life','es','armour','evasion','add','spell','speed','fire','cold','lightning','chaos','move','dex','str','int']
const cacheId=(game,league)=>'gear.manual.'+JSON.stringify([game,league])
const allSlots=Object.keys(slotNames).filter(k=>!['Quiver','Other'].includes(k))

function glance(a,b){
  if(!a||!b||!compatible(b,a.slot))return null
  const rows=compareEquipment(a,b).flatMap(([,r])=>r).filter(x=>x.diff!=null&&x.diff!==0)
  const hints=node('div','','swapDeltas')
  const rank=r=>topKeys.includes(r.key)?topKeys.indexOf(r.key):100
  for(const r of rows.sort((x,y)=>rank(x)-rank(y)).slice(0,3)){
    hints.append(node('span',r.label.replace('武器 ','')+' '+signed(r.diff)+(r.unit==='%'?'%':r.unit),signClass(r)))
  }
  if(!rows.length)hints.append(node('span','已解析數值沒有可顯示的差異。'))
  return hints
}
function table(rows,head='差額',scenario=false){
  const box=node('div','','diffTable')
  const line=node('div','','diffRow diffHead')
  for(const s of ['項目','現裝',scenario?'換裝後':'候選',head])line.append(node('span',s))
  box.append(line)
  for(const r of rows){
    const row=node('div','','diffRow')
    row.dataset.metric=r.key
    const unit=r.unit==='%'?'%':''
    const display=n=>n==null?'—':fmt(n)+unit
    const right=node('strong',labelDiff(r),signClass(r))
    if(ratio(r))right.append(node('small',ratio(r)))
    row.append(node('span',r.label),node('span',display(r.oldValue)),node('span',display(r.newValue)),right)
    box.append(row)
    if(r.note)box.append(node('small',r.note,'formulaLine'))
  }
  return box
}
function gradeDetails(item){
  const rows=item?.grades
  if(!Array.isArray(rows)||!rows.length)return null
  const wrap=node('details','','gearGrades'),top=node('summary')
  top.append(node('span','詞綴階級'))
  const chips=node('span','','gradeStrip')
  const assumed=rows.some(r=>r.label?.includes('推定'))
  if(assumed)chips.append(node('small','含推定'))
  const numbers=rankNumbers(rows.map(r=>r.label))
  if(numbers.length)for(const n of numbers)chips.append(gradeTag(n))
  else chips.append(node('small','階級未知'))
  top.append(chips);wrap.append(top)
  for(const line of gradeGroups(rows.slice(0,30))){
    const row=node('div','','gradeLine')
    row.append(gradeTag(line.label),node('span',line.text))
    wrap.append(row)
  }
  if(assumed)wrap.append(node('small','推定值依 PoB 2 v0.26.0 的底材與詞綴範圍比對，請以進階說明為準。'))
  if(rows.some(r=>r.label.includes('未知')))wrap.append(node('small',item.game===2?'若缺少階級，可在遊戲按 Ctrl + Alt + C 複製進階說明。':'若缺少階級，請貼上含「階層」的進階說明。'))
  return wrap
}
function detailsOf(g){
  const box=node('details','','gearDetails')
  box.append(node('summary','已讀取數值與算式'))
  for(const [key,label,unit] of visibleStats){
    const val=g.stats[key]
    if(val==null||val===0)continue
    const math=briefMath(g,key)
    const info=node('div','','calcLine')
    info.append(node('span',label),node('span',(math.startsWith('面板 ')?'面板':math+' =')+' '+fmt(val)+(unit||'')))
    box.append(info)
  }
  if(g.math.range)box.append(node('div','物理區間　'+g.math.range,'formulaLine'))
  return box
}

export class GearPanel{
  constructor(state){
    this.state=state
    this.roles=new RoleBook(this)
    this.session=new Map()
    this.locations=new WeakMap()
    this.forms=new Map()
    this.page='compare';this.slot=null;this.ticket=0;this.skills=new Map()
    this.ready=this.load()
    $('compareGear').onclick=()=>this.open()
    $('gear').addEventListener('close',()=>{
      if($('gear').open)return
      if($('toast').closest('#gear'))document.body.append($('toast'))
      this.hint()
    })
  }
  async load(){
    try{
      const [data]=await Promise.all([loadEquipment(),this.roles.ready])
      this.db=data;this.hint()
    }catch{this.loadFailed=true}
  }
  get profile(){return this.state().game===2?this.roles.profile:null}
  get manualKey(){return cacheId(this.state().game,this.state().league)}
  get personal(){return this.profile?this.profile.key+'|'+this.profile.received:this.manualKey}
  get manual(){return readSetting(this.manualKey,{})||{}}
  get item(){
    const {currentText,game,sheet}=this.state()
    return gearFromText(currentText,game,this.db,'',sheet?.item?.category||sheet?.category)
  }
  get slots(){return [...new Set([...allSlots,...Object.keys(this.profile?.items||{}),...Object.keys(this.manual),...(this.candidate?[this.candidate.slot]:[])])]}
  current(slot=this.slot){
    const p=this.profile
    if(p){
      const replacement=this.session.get(this.personal+'|'+slot)
      if(replacement)return replacement
      return gearFromText(p.items[slot],2,this.db,slot)
    }
    const m=this.manual[slot]
    return m&&m.stats&&m.math&&m.game===this.state().game?m:null
  }
  assign(g,slot){
    if(!g||!compatible(g,slot)){toast('裝備部位不相符，請先選擇正確欄位。');return}
    const value={...g,slot}
    if(this.profile)this.session.set(this.personal+'|'+slot,value)
    else{
      const data={...this.manual,[slot]:value}
      const encoded=JSON.stringify(data)
      store(this.manualKey,encoded)
      if(store(this.manualKey)!==encoded){toast('儲存失敗，請確認本機空間。');return}
    }
    this.slot=slot
    this.forms.delete(this.personal)
    this.draw();this.hint()
  }
  forget(slot){
    if(this.profile)this.session.delete(this.personal+'|'+slot)
    else{
      const data={...this.manual}
      delete data[slot];store(this.manualKey,JSON.stringify(data))
    }
    this.forms.delete(this.personal);this.draw();this.hint()
  }
  hint(item=this.item){
    const line=$('gearHint')
    line.hidden=true;line.replaceChildren();line.classList.remove('inlineGrades')
    if(!this.db)return
    if(!item||!Object.keys(item.stats).length)return
    const slot=chooseSlot(item,this.profile,this.lastGame===this.state().game?this.slot:null)
    const now=this.current(slot)
    const compare=button(now?'換裝驗算':'比較／存現裝',()=>this.open(item),'chip')
    const grades=gradeDetails(item)
    if(!now&&grades){
      compare.title=slotLabel(slot)+' · 比較傷害與防禦，或存為現裝'
      line.classList.add('inlineGrades')
      line.append(grades,compare)
      line.hidden=false
      return
    }
    const row=node('div','','gearActions')
    row.append(node('span',now?'比較 '+slotLabel(slot)+' · '+now.name:slotLabel(slot)+'　可驗算傷害與防禦'),compare)
    line.append(row)
    if(now){
      const chips=glance(now,item)
      if(chips)line.append(chips)
    }
    if(grades)line.append(grades)
    line.hidden=false
  }
  listing(item,price,ticket,watch){
    const {sheet,game,league}=this.state()
    if(watch&&(game!==watch.game||league!==watch.league))return node('small','切換到 PoE '+watch.game+' 的「'+watch.league+'」即可與現裝比較。','watchedScope')
    const g=gearFromListing(item,watch||sheet,this.db)
    if(!g||!Object.keys(g.stats).length)return null
    const slot=chooseSlot(g,this.profile,this.lastGame===game?this.slot:null)
    const baseline=this.current(slot)
    const wrap=node('div','','listingDiff'),quick=glance(baseline,g)
    if(quick)wrap.append(node('small','對照 '+slotLabel(slot)+' · '+baseline.name+(baseline.estimated?.length?'（含推估）':'')),quick)
    wrap.append(button('與現裝比較',()=>{
      $('detail').close()
      const candidate={...g,price}
      if(ticket)this.locations.set(candidate,ticket)
      this.open(candidate)
    },'primary'))
    return wrap
  }
  async open(candidate,tab='compare'){
    await this.ready
    if(!this.db){
      this.ready=this.load();await this.ready
      if(!this.db){toast('底材資料載入失敗，請重新開啟。');return}
    }
    const game=this.state().game
    if(this.lastGame!==game)this.slot=null
    this.lastGame=game
    this.candidate=candidate||this.item
    this.slot=chooseSlot(this.candidate,this.profile,this.slot)
    this.page=tab
    this.draw()
    showDialog('gear')
  }
  useSlot(slot){
    this.slot=slot;this.lastGame=this.state().game
    if(!this.candidate&&compatible(this.item,slot))this.candidate=this.item
    this.page='compare';this.draw()
  }
  draw(){
    const host=$('gearBody'),game=this.state().game
    $('gear').scrollTop=0
    const tabs=node('div','','tabs gearTabs')
    const pages=[['compare','裝備差異'],['model','角色試算']]
    if(game===2&&native&&!international)pages.push(['engine','PoB 2 驗算'])
    if(game===2&&!international)pages.push(['roles','靈鑑 · 角色紀錄'])
    for(const [key,title] of pages){
      const b=button(title,()=>{this.page=key;this.draw()})
      b.setAttribute('aria-pressed',String(this.page===key));tabs.append(b)
    }
    host.replaceChildren(tabs)
    if(this.page==='roles'){this.roles.render(host);return}
    if(!this.slot)this.slot=chooseSlot(this.candidate,this.profile,null)
    const opts=this.slots.map(slot=>[slot,slotLabel(slot)+(this.current(slot)?' · 已有':'')])
    const slot=drop('compareSlot',opts,this.slot,v=>{this.slot=v;this.draw()})
    const strip=node('div','','equipTop')
    const role=this.profile
    const select=drop('compareProfile',[['','手動裝備 · '+(this.state().league||'本機')],...[...this.roles.all].map(([k,r])=>[k,r.last.name+' · Lv.'+r.last.level+' '+r.last.league])],
      role?.key||'',key=>{
        this.roles.select(key)
        this.slot=chooseSlot(this.candidate,this.profile,null);this.draw()
      })
    if(game===2)strip.append(labeled('比較基準',select))
    else strip.append(node('span','一代 · '+this.state().league))
    strip.append(labeled('裝備欄位',slot))
    host.append(strip)
    if(role){
      host.append(node('small','來源 '+role.source+'　'+(role.sourceTime||'時間未提供')+'　·　武器組 '+role.weapon+'　·　請核對遊戲現況。','wait'))
    }else if(game===2&&!international&&!this.roles.all.size){
      const link=node('div','','flex')
      if(native)link.append(button('讀取靈鑑現裝',()=>{this.page='roles';this.draw();this.roles.request('local')},'chip'))
      link.append(button('匯入靈鑑或 PoB 2',()=>{this.page='roles';this.draw()},'link'))
      host.append(link)
    }
    const a=this.current(),b=this.candidate
    const cards=node('div','','gearCards')
    this.card(cards,a,true);this.card(cards,b,false)
    host.append(cards)
    if(this.page==='engine'&&!role){
      host.append(node('p','請先在「靈鑑 · 角色紀錄」匯入二代角色。引擎需要角色技能與已配置天賦。'))
      return
    }
    if(!a||!b){
      host.append(node('p','先貼上目前穿戴的裝備，再貼候選裝備。也可從掛單明細點「與現裝比較」。二代請用 Ctrl + Alt + C 複製。'))
      return
    }
    if(!compatible(b,this.slot)){host.append(node('p','候選裝備與目前部位不符，請選擇「'+slotLabel(b.slot)+'」或更換候選物品。','bad'));return}
    if(!Object.keys(a.stats).length||!Object.keys(b.stats).length){host.append(node('p','其中一件物品沒有支援的面板或無條件詞綴，無法計算差異。','bad'));return}
    const issues=[]
    if(a.estimated?.length||b.estimated?.length)issues.push('含底材推估'+(a.qualityUnknown||b.qualityUnknown?'，缺少品質時以 0% 計':''))
    if(a.noDamage||b.noDamage)issues.push('缺少可驗算的武器傷害或攻速')
    if(a.noDefence||b.noDefence)issues.push('部分防具面板缺失')
    if(a.limited||b.limited)issues.push('物品資料可能不完整')
    if(a.omitted||b.omitted)issues.push('另有 '+(a.omitted+b.omitted)+' 行未計入')
    if(issues.length)host.append(node('div',issues.join('。')+'。','gearCaution'))
    if(this.page==='engine'){this.engine(host,a,b);return}
    if(this.page==='model'){this.model(host,a,b);return}
    const groups=compareEquipment(a,b)
    host.append(node('small','差額＝候選 − 現裝。百分比屬性用百分點表示。點開卡片可核對算式。'))
    for(const [title,rows] of groups)host.append(node('h3',title),table(rows))
    host.append(node('p','每件武器的 DPS 以面板每擊均傷乘每秒攻擊次數計算。物品比較不計暴擊期望、命中、裝填、特殊觸發、天賦與技能連動。'))
  }
  card(cards,g,current){
    const side=current?'目前裝備':'候選裝備'
    const box=node('div','','gearCard')
    box.id=current?'currentGear':'nextGear'
    const head=node('div','','gearActions')
    const alt=current&&this.profile&&this.session.has(this.personal+'|'+this.slot)
    const edit=()=>{
      const raw=node('textarea')
      raw.id=current?'pasteCurrent':'pasteCandidate';raw.spellcheck=false;raw.maxLength=16000
      raw.placeholder='在此貼上'+side+'全文'
      const err=node('small','','bad')
      const go=()=>{
        const item=gearFromText(raw.value,this.state().game,this.db)
        if(!item||!Object.keys(item.stats).length){err.textContent='無法讀到裝備數值。請確認版本、已鑑定狀態及完整物品文字。';return}
        const slot=chooseSlot(item,this.profile,this.slot)
        if(current){
          const ok=button((this.profile?'本次套用':'儲存現裝')+' · '+slotLabel(slot),()=>this.assign(item,slot),'primary')
          box.replaceChildren(head,node('strong',item.name),detailsOf(item),node('small',this.profile?'只供這次比較，更新角色後恢復。':this.current(slot)?'將取代星衡內這個部位的現裝。':'僅存於此裝置與聯盟。'),ok,button('取消',()=>this.draw(),'link'))
        }else{
          this.candidate=item;this.slot=slot;this.draw()
        }
      }
      box.replaceChildren(head,raw,err,button('讀取'+side,go,'secondary'),button('取消',()=>this.draw(),'link'))
      raw.focus()
    }
    head.append(node('span',alt?'現裝 · 本次覆核':side),button('貼上',edit,'chip'))
    box.append(head)
    if(g){
      box.append(node('strong',g.name),node('small',[g.base!==g.name?g.base:'',g.level?'物等 '+g.level:'',g.source,g.estimated?.length?'含推估':'',g.price||''].filter(Boolean).join(' · ')))
      const rows=visibleStats.filter(([k])=>g.stats[k]).slice(0,3)
      const strip=node('div','','gearNumbers')
      for(const [k,label,unit] of rows)strip.append(node('span',label+' '+fmt(g.stats[k])+(unit||'')))
      box.append(strip)
      const grades=gradeDetails(g)
      if(grades)box.append(grades)
      box.append(detailsOf(g))
      const buy=!current&&locator(this.locations.get(g))
      if(buy)box.append(buy)
    }else{
      box.append(node('p',current?'尚未提供'+slotLabel(this.slot):'貼上要比較的物品'))
    }
    if(current&&g&&(!this.profile||alt)){
      const remove=button(alt?'恢復角色紀錄':'清除此部位',()=>{
        remove.replaceWith(button('確定清除',()=>this.forget(this.slot),'chip bad'),button('取消',()=>this.draw(),'link'))
      },'link')
      box.append(remove)
    }
    if(!current&&g&&compatible(g,this.slot)){
      const apply=button('設為現裝',()=>{
        apply.replaceWith(node('small',this.profile?'本次覆核，不修改角色紀錄。':'將儲存在本機，並取代此部位的手動現裝。'),
          button('確認設為現裝',()=>{this.candidate=null;this.assign(g,this.slot)},'chip'),button('取消',()=>this.draw(),'link'))
      },'link')
      box.append(apply)
    }
    cards.append(box)
  }
  model(host,a,b){
    const stat=this.profile?.stats||{}
    const id=this.personal+'|'+this.slot
    if(!this.forms.has(id)){
      const initial={life:stat.Life,es:stat.EnergyShield,armour:stat.Armour,evasion:stat.Evasion,hit:1000}
      for(const [key] of elements){
        const field=key[0].toUpperCase()+key.slice(1)+'Resist'
        const over=stat[field+'OverCap'],cap=stat[field+'Max']??75
        if(stat[field]!=null&&(stat[field]<cap||over!=null))initial[key]=stat[field]+Math.max(0,over||0)
        initial[key+'Cap']=cap
      }
      this.forms.set(id,initial)
    }
    const values=this.forms.get(id)
    const fields=node('div','','modelFields'),more=node('details','','sourcePane')
    const main=this.current(this.profile?.weapon==='II'?'Weapon 1 Swap':'Weapon 1')
    const output=node('div','','modelOut')
    const update=()=>{
      output.replaceChildren()
      try{
        const rows=simulate(a,b,values,main)
        if(rows.length)output.append(table(rows,'變化',true))
        else output.append(node('p','填入角色面板後即可驗算對應欄位。空白項目不推估。'))
      }catch(e){output.append(node('p',e.message,'bad'))}
    }
    const add=(target,key,label,example='未填')=>{
      const field=node('input')
      field.id='model-'+key;field.type='number';field.step='any';field.inputMode='decimal'
      field.value=values[key]??'';field.placeholder=example
      field.oninput=()=>{values[key]=field.value;update()}
      target.append(labeled(label,field))
    }
    add(fields,'hit','單次擊中傷害')
    add(fields,'armour','現有總護甲')
    add(fields,'life','現有生命')
    add(fields,'es','現有能量護盾')
    add(fields,'evasion','現有閃避值')
    for(const [key,name] of elements)add(fields,key,name+'抗性（未封頂）')
    const advanced=node('div','','modelFields')
    for(const [k,title] of [['life','生命'],['es','能量護盾'],['armour','護甲'],['evasion','閃避']])add(advanced,k+'Factor',title+'增量倍率','1')
    for(const [key,name] of elements)add(advanced,key+'Cap',name+'抗性上限 %','75')
    more.append(node('summary','調整增量倍率與抗性上限'),node('p','預設倍率 1。若每 1 點裝備護甲可增加 2.4 點角色護甲，請填 2.4。請依角色被動、技能與增益核對。'),advanced)
    const inputs=node('div','','modelFields')
    if(a.weapon&&b.weapon||main?.stats.dps&&(a.stats.add||b.stats.add)){
      add(inputs,'skillDps','現用攻擊技能 DPS')
      add(inputs,'flat','其他每擊平均點傷','0')
      host.append(node('h3','攻擊試算'),inputs,
        node('small','其他點傷不包含主手及比較欄位。以相同技能、命中、攻速倍率和傷害倍率等比估算。法術、裝填、轉傷與重複攻擊不適用。'))
    }
    host.append(node('h3','防禦試算'),node('small','輸入穿著現裝時的角色面板。生命、護甲、能盾與閃避只計直接數值差，未連動屬性或全域加成。單次承傷分傷害類型獨立試算。'),
      fields,more,output,node('small','這裡的輸入只留在本次程式內。完整技能輸出仍需核對遊戲或 PoB 2。'))
    update()
  }
  engine(host,a,b){
    const p=this.profile
    const group=gemOptions(p,this.db)
    const preferred=this.skills.get(p.key)||String(p.skills.findIndex(s=>p.activeSkill&&s.startsWith(p.activeSkill))+1)
    const output=node('div','','modelOut');output.id='proofOutput'
    const skill=drop('proofSkill',group,preferred,value=>{this.skills.set(p.key,value);output.replaceChildren()})
    const tools=node('div','','flex')
    const use=engine=>{
      if(this.working){toast('請等上一筆驗算完成。');return}
      output.replaceChildren()
      try{
        const request=prepareBuild(p,this.slot,a,b,skill.value,this.db)
        const ticket=++this.ticket
        this.working={ticket,request,a,b,output,skill,tools}
        output.append(node('p','正在本機校驗並執行 PoB 2…'))
        skill.disabled=true
        for(const btn of tools.children)btn.disabled=true
        send({action:'calculate',engine,ticket,before:request.before,after:request.after})
      }catch(e){output.append(node('p',e.message,'bad'))}
    }
    if(this.engineReady)tools.append(button('沿用已選引擎計算',()=>use('again'),'primary'))
    tools.append(button('使用靈鑑的 PoB 2',()=>use('local'),this.engineReady?'chip':'primary'),
      button('選取官方 ZIP',()=>use('pick'),'secondary'),button('PoB 2 下載頁 ↗',()=>go(officialPob),'link'))
    host.append(labeled('要驗算的主技能組',skill),tools,output,
      node('p','使用官方免安裝 ZIP v0.26.0，先核對 SHA-256 再於本機執行。這次只替換所選部位。靈鑑必須在執行中且已備有同版壓縮檔，或自行選取檔案。'),
      node('p','採用記錄內的等級、裝備組、技能與天賦，並以 PoB 2 預設敵人及增益重新計算。未套用戰鬥設定、條件式增益與所有變體。遊戲面板及實戰結果可能不同。'))
  }
  accept(msg){
    const job=this.working
    if(!job||msg.ticket!==job.ticket)return
    const {output,skill,tools,request,a,b}=job
    this.working=null
    if(!msg.error)this.engineReady=true
    if(!output.isConnected)return
    skill.disabled=false
    for(const btn of tools.children)btn.disabled=false
    output.replaceChildren()
    try{
      if(msg.error)throw Error(msg.error)
      const result=engineSummary(msg.data,request,a,b)
      const label=Object.hasOwn(this.db.names,result.skill)?this.db.names[result.skill]:result.skill
      output.append(node('h3','PoB 2 · '+label),node('small','引擎裝備 '+result.gearCount+' 件　·　計入節點 '+result.count+' 個，含起始點。'))
      if(result.warnings.length){
        const note=node('div','','gearCaution')
        note.append(node('strong','以下差異只供參考'))
        for(const alert of result.warnings)note.append(node('div',alert))
        output.append(note)
      }
      const unseen=new Set()
      for(const [label,side] of [['現裝',msg.data.before],['候選',msg.data.after]]){
        if(!Array.isArray(side.unhandled))continue
        for(const m of side.unhandled){
          if(!m.text)continue
          const title=slotLabel(m.slot)+'　'+m.text
          const detail=(m.slot===request.slot?label+' · ':'')+title
          unseen.add(detail)
        }
      }
      if(unseen.size){
        const explain=node('details','','sourcePane')
        explain.append(node('summary','核對未完整解析的詞綴 · 重複項目合併'))
        for(const s of unseen)explain.append(node('div',s,'unhandled'))
        output.append(explain)
      }
      const key=new Set(['TotalDPS','CombinedDPS','Life','EnergyShield','Armour','Evasion','TotalEHP','PhysicalMaximumHitTaken'])
      const focus=result.rows.filter(r=>key.has(r.key)||r.diff!==0)
      const rest=result.rows.filter(r=>!focus.includes(r))
      output.append(table(focus,'差額',true))
      if(rest.length){
        const extra=node('details','','sourcePane')
        extra.append(node('summary','其他未變動數值 · '+rest.length+' 項'),table(rest,'差額',true))
        output.append(extra)
      }
      output.scrollIntoView({block:'start'})
    }catch(e){output.append(node('p',e.message,'bad'))}
  }
}
