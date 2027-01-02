import {$,button,node,check,go,labeled,native,store,readSetting,showDialog,send} from './ui.mjs'
import {forgePool,forgeBases,weightScenario} from './forge-pool.mjs'
import * as special from './forge-special.mjs'
import {routes,validate,allowed,sideName,fits,satisfied,finance,expense,tiers} from './forge-engine.mjs'
import {forgeOrigin,originLinks} from './forge-origin.mjs'
import {readForgeItem,bloodOptions} from './forge-item.mjs'
import {seasonMods,seasonActions,seasonLinks} from './forge-season.mjs'
import {craftActions,craftLinks,craftLimits} from './forge-crafts.mjs'
import {revealOptions,modes,startOptions,shopping,nextStep,protectTransition,logCharge,undoCharge,reassess} from './forge-guide.mjs'
import {fetchForgePrices} from './forge-prices.mjs'
import {request} from './core.mjs'
import {publicLink,formatQueryBody,analyze} from './analysis.mjs'
import {listingQuote} from './market-tools.mjs'
import {exchangeBook} from './exchange.mjs'
import {gearFromText,compatible,compareEquipment} from './equipment.mjs'
import {slotLabel} from './profiles.mjs'
import {international} from './realm.mjs'
import {navigation,editing,starterPlans} from './forge-workspace.mjs'

import {div,row,grid,txt,small,head,btn,fmt,ex,pct,tag,strength,input,num,choice,details,metric} from './forge-controls.mjs'
import {Scout,rescuePanel} from './forge-scout-ui.mjs'
import {keyFor} from './forge-balance.mjs'
import {predict,predictionPage,resetForecast} from './forge-forecast-ui.mjs'
import {rescueRoutes} from './forge-rescue.mjs'
import {actionBasis,branchPanel,oddsPanel} from './forge-odds-ui.mjs'
import {catalystModel,methodRules,ringReveal,methodLinks} from './forge-methods.mjs'
const tip='數字為相對權重，會依物等、空位、同組及預兆重新計算分母。清空欄位可回復該列來源值。等權對照把所有可出階級設為 1，不會混入社群數值。'
const rarities={normal:'普通',magic:'魔法',rare:'稀有'}
const cats=[['mana','神經催化劑'],['life','血肉催化劑'],['attribute','適性催化劑'],['defences','甲殼催化劑'],['fire','索伏的催化劑'],['cold','托沃的催化劑'],['lightning','艾許的催化劑'],['chaos','夏烏拉的催化劑'],['physical','烏爾尼多的催化劑'],['attack','掠奪催化劑'],['caster','嘶鳴催化劑'],['speed','飛掠催化劑'],['minion','死靈催化劑']]
const blank=()=>({base:'憶念之戒',level:81,rarity:'rare',mods:[],goals:[],unknown:[],prices:{},weights:{},stock:{},starts:{},ledger:[],quality:0,mult:1,grade:0,directed:true})
const trim=m=>m.forgemark?m:({id:m.id,crafted:m.crafted,merged:m.merged,season:m.season,desecrated:m.desecrated,essence:m.essence,actual:m.actual,fracture:m.fracture,lock:m.lock,veiled:m.veiled})
function originGuide(s,genesis){
 const grouped=new Map()
 for(const m of genesis){
  const text=forgeOrigin(m,s.base)
  if(!grouped.has(text))grouped.set(text,new Map())
  const group=grouped.get(text)
  if(!group.has(m.group)||group.get(m.group).tier>m.tier)group.set(m.group,m)
 }
 const box=details('特殊詞如何取得 · '+genesis.length+' 個階級',
  small('這些詞可從實物辨識，不計入一般通貨的命中率。'))
 for(const [why,labels] of grouped){
  const options=details('查看 '+labels.size+' 組詞綴 · 目前物等最高階',
   ...[...labels.values()].map(m=>row(small(sideName[m.side]+' T'+m.tier),txt(m.text))))
  box.append(div('fgOrigin',txt(why),options))
 }
 box.append(details('查證來源',...originLinks.map(({title,url})=>{
  const link=input(title,url);link.readOnly=true;link.onclick=()=>link.select()
  return labeled(title,link)
 })))
 return box
}
const quota=s=>craftLimits(s.base,s.rarity)
const clean=t=>t.toLowerCase().replace(/\s+/g,'').replace(/魔力上限/g,'最大魔力').replace(/生命上限/g,'最大生命').replace(/回魔/g,'魔力回復率')
const keyword=t=>({血量:'最大生命',跑速:'移動速度',移速:'移動速度',混抗:'混沌抗性',火抗:'火焰抗性',冰抗:'冰冷抗性',電抗:'閃電抗性',攻速:'攻擊速度',施速:'施法速度',爆率:'暴擊率',暴率:'暴擊率',稀有:'物品稀有度'})[t]||clean(t)
const ordinary=m=>!m.genesis&&!m.essence&&!m.veiled&&!m.mark&&!m.season&&!m.forgemark
let tradeId=870000000
export function forgeQuery(s,league,trade,baseOnly=false){
 const job=request({base:s.base.replace(/（[^）]+）$/,''),rare:true},2,league,{status:'available',corrupted:'false',ilvl:baseOnly?s.level:undefined})
 const q=job.body.query
 q.filters.type_filters.filters.rarity.option=baseOnly?'nonunique':'rare'
 const known=new Set(Object.keys(trade.atlas?.entries||{}))
 const byId=new Map()
 const omitted=[]
 for(const m of baseOnly?s.mods.filter(m=>m.fracture||m.mark||m.forgemark):s.goals){
  const id=baseOnly&&m.fracture?m.tradeId?.replace('explicit.','fractured.'):m.tradeId
  if((m.mark||m.forgemark||m.legacy)&&known.has(id)){
   const [stat,option]=id.split('|')
   q.stats[0].filters.push({id:stat,value:{option:+option}})
   continue
  }
  if(m.forgemark||m.legacy||!id||!Number.isFinite(m.min)||m.parts?.length!==1||m.min<0||!known.has(id)){omitted.push(m.text);continue}
  byId.set(id,(byId.get(id)||0)+m.min)
 }
 q.stats[0].filters.push(...Array.from(byId,([id,min])=>({id,value:{min}})))
 return {job,omitted}
}
export class Forge{
 constructor(state,gear){
  this.state=state;this.gear=gear;this.dialog=$('forge')
  this.dialog.onclose=()=>{if(!this.dialog.open){this.stop();this.exitTrial();this.scout=null;this.netPins=null;this.missFrames=[]}}
  $('forgeClose').onclick=()=>this.dialog.close()
  $('forgeDesk').onclick=$('openForge').onclick=()=>this.open()
  this.dialog.addEventListener('paste',e=>{
   if(e.target.tagName==='TEXTAREA'||!this.s)return
   const t=e.clipboardData?.getData('text')
   if(e.target.tagName==='INPUT'&&!/(稀有度|Rarity)\s*[:：]/i.test(t))return
   if(t){e.preventDefault();this.ingest(t)}
  })
 }
 stop(){
  this.forecastBusy=false
  this.worker?.terminate();this.worker=null
  this.controller?.abort();this.controller=null
  this.ticket=(this.ticket||0)+1
  this.busy=false
 }
 close(){this.stop();this.dialog.close()}
 message(t){$('forgeMsg').textContent=this.unsaved?'本機儲存失敗，本次修改只保留在視窗內。'+t:t}
 async open(raw){
  const ctx=this.state()
  if(international||ctx.game!==2||!ctx.market)return
  this.exitTrial();this.stop();resetForecast(this);this.context=ctx;this.edits=null;const ticket=this.ticket
  showDialog('forge')
  $('forgeInner').replaceChildren(txt('讀取詞池…'))
  this.message('');this.page=0;this.mode='goals';this.word='';this.side='';this.confirm=null
  try{
   if(!this.data)[this.data,this.special]=await Promise.all(['forge','forge-special'].map(async file=>{
    const r=await fetch('./data/'+file+'.json');if(!r.ok)throw Error('資料讀取失敗');return r.json()
   }))
   if(ticket!==this.ticket||!this.dialog.open)return
   this.bases??=forgeBases(this.data).filter(b=>{
    const type=this.baseType(b)
    return type&&!/Jewel|Flask|Charm|Limb|Coin|Fishing/.test(type)&&forgePool(this.data,b,100).length
   })
   const key='forge.2.weights.'+this.data.weightVersion+'.'+ctx.league
   if(this.key!==key){
    this.scout=null;this.scoutNeeds=[];this.plan=null;this.startResults=null;this.order=null;this.chosen=null;this.key=key;this.quoteProposal=null;this.changedText=null;this.s=blank();this.live={};this.sims=[];this.previous=null
    const current=readSetting(key,null)
    const saved=current||readSetting('forge.2.'+ctx.league,null)
    if(saved?.version===this.data.sha256&&this.bases.includes(saved.base)){
     this.s={...blank(),...saved}
     if(!current){
      this.s.weights={};this.s.equal=false
      this.message('已複製舊計畫至新版。原等權設定保存在舊計畫，請核對物品與新版階級。')
     }
     this.prepare()
     const find=m=>{if(m.forgemark)return m;const row=this.all.find(x=>x.id===m.id&&x.essence===m.essence);if(!row)throw Error('存檔詞池已變更');return {...row,...trim(m)}}
     try{this.s.mods=saved.mods.map(find);this.s.goals=saved.goals.map(find)}catch{this.s=blank();this.message('未能還原舊詞池，請重建目標。')}
    }
   }
   this.prepare()
   if(raw)this.ingest(raw)
   else this.draw(true)
  }catch(e){this.message(e.message);$('forgeInner').replaceChildren(txt('未能開啟天工，請核對資料檔。'))}
 }
 baseType(b){
  return this.gear.db?.bases[this.gear.db?.byName?.get(b)||b]?.type||
   (b==='符煉制裁者外衣'?this.data.bases['Runemastered Reckoner Jacket']?.[2]:undefined)
 }
 emptyPlan(base,level){
  return {...blank(),base,level,prices:{...this.s.prices},stock:{...this.s.stock}}
 }
 prepare(){
  const s=this.s
  this.scenario=weightScenario(forgePool(this.data,s.base,s.level),s.weights,s.equal)
  this.pool=this.scenario.rows
  this.genesis=forgePool(this.data,s.base,s.level,true)
  if(this.lastBase!==s.base)this.weightWord=''
  this.lastBase=s.base
  this.extra=special.forgeSpecial(this.special,s.base,s.level)
  this.veil=(special.forgeVeiled?.(this.special,s.base,s.level)||[]).map(m=>({...m,veiled:true}))
  this.all=[...this.pool,...this.extra,...this.veil,...this.genesis]
  this.kind=this.baseType(s.base)
  this.marks=bloodOptions(this.kind,s.level,s.base)
  s.type=this.kind
  if(this.kind==='Belt')s.catalyst=null
  this.seasonPool=seasonMods(this.kind,s.level,s.base).map(m=>({...m,season:true,lock:true}))
  this.all.push(...this.marks,...this.seasonPool)
  s.bone=/Ring|Amulet|Belt/.test(this.kind)?'古老的鎖骨':/Helmet|Boots|Body Armour|Shield|Gloves|Focus/.test(this.kind)?'古老的肋骨':'古老的顎骨'
 }
 save(){
  if(this.trail?.length)return
  const s=this.s
  const payload=JSON.stringify({...s,version:this.data.sha256,mods:s.mods.map(trim),goals:s.goals.map(trim)})
  store(this.key,payload)
  this.unsaved=store(this.key)!==payload
 }
 revise(message){
  if(this.mode==='goals'){
   delete this.s.buy;delete this.s.buySource;delete this.s.sale;delete this.s.saleSource;delete this.s.predictId
  }
  this.chosen=null;this.order=null;this.rescueFirst=null
  this.change(message,false,true)
 }
 change(message='',top=false,affixEdit=false){
  if(!affixEdit)this.edits=null
  resetForecast(this)
  if(!this.trail?.length&&!this.scoutTrial&&this.scout&&!this.scout.matches())this.scout=null
  this.stop();this.plan=null;this.startResults=null;this.sims=[];this.quoteProposal=null;this.confirm=null
  this.save();this.message(message);this.draw(top)
 }
 async price(names){
  if(this.worker)return this.message('請先停止模擬。')
  if(this.busy){this.stop();this.message('已停止。');this.draw();return}
  const ctx=this.context,ticket=this.ticket
  const wanted=names.filter(n=>!this.s.prices[n]&&n!=='崇高石')
  if(!wanted.length)return this.message('已手填所有價格，清空單價即可重新取價。')
  resetForecast(this);this.plan=null;this.startResults=null;this.busy=true;this.controller=new AbortController()
  for(const n of wanted)delete this.live[n]
  this.sims=[];this.draw()
  try{
   const result=await fetchForgePrices({...ctx,signal:this.controller.signal},wanted,t=>this.message(t))
   if(ticket!==this.ticket||ctx.league!==this.state().league)return
   Object.assign(this.live,result)
   const ok=Object.values(result).filter(x=>x.price>0).length
   this.change('本次取價 '+ok+' / '+wanted.length+' 項。缺價請查看各列說明或手填。')
  }catch(e){if(ticket===this.ticket)this.change(e.message)}
 }
 ingest(raw,newPlan=false){
  this.offerNew=null
  const recalc=this.page===7&&!this.trail?.length
  if(this.trail?.length)this.exitTrial()
  try{
   let hint
   try{hint=analyze(raw,this.context.market,{league:this.context.league})?.base}catch{}
   const next=readForgeItem(raw,this.data,this.special,hint)
   if(!this.bases.includes(next.base))throw Error('此類底材尚不支援一般打造規則。')
   const previous=structuredClone(this.s)
   const different=next.base!==this.s.base||next.level!==this.s.level
   if(different&&!newPlan&&(this.s.goals.length||this.s.mods.length||this.s.ledger.length)){
    this.offerNew=raw
    throw Error('底材或物等不同，可用這件另開計畫。')
   }
   if(different||newPlan){
    this.s={...blank(),prices:this.s.prices,stock:{...this.s.stock}}
    this.word='';this.side='';this.scout=null
   }else{
    for(const m of this.s.mods.filter(x=>x.fracture||x.lock&&!x.forgemark&&!x.mark)){
     const copy=next.mods.find(x=>x.id===m.id)
     if(!copy||m.fracture&&!copy.fracture)throw Error('原保留詞或破裂標記未讀到，請核對裝備。')
     copy.lock=m.lock
    }
   }
   const before=satisfied(this.s.mods,this.s.goals).length
   const prior=satisfied(this.s.mods,this.s.goals)
   const lost=prior.filter(g=>!next.mods.some(m=>fits(m,g)))
   this.rescueFirst=null;this.chosen=null;this.previous=previous;delete this.s.resale
   const changes=reassess(this.s,next)
   if(next.mods.some(m=>m.forgemark||m.mark)){this.art='season';this.artWord=''}
   Object.assign(this.s,next,{quality:0,changes})
   this.order=null
   this.prepare()
   this.mode=next.unknown.length?'mods':'goals'
   this.page=next.unknown.length?0:next.mods.some(m=>m.forgemark||m.mark)?4:this.s.goals.length?(this.s.guided?5:1):0
   this.changedText=null
   const refresh=recalc&&!next.unknown.length&&this.page!==4
   if(refresh)this.page=7
   this.change(next.unknown.length?'部分詞綴需核對，已停止建議。':'已依新實物重算 · 達標 '+before+' → '+satisfied(next.mods,this.s.goals).length+(lost.length?' · 需補回 '+lost.map(x=>x.text).join('、'):''),true)
  if(refresh)this.jump(7)
  }catch(e){this.changedText=raw||' ';this.page=0;this.change('本次未匯入，保留舊計畫。'+e.message,true)}
 }
 draw(top=false){
  const s=this.s,d=$('forgeInner'),scroll=d.scrollTop
  const scrollLists=[...d.querySelectorAll('.fgList')].map(n=>n.scrollTop)
  const opened=[...d.querySelectorAll('details[open]')].map(n=>n.firstElementChild.textContent)
  const done=satisfied(s.mods,s.goals)
  this.prices={...Object.fromEntries(Object.entries(this.live).map(([k,v])=>[k,v.price])),...s.prices,'崇高石':1}
  const valid=!this.changedText&&!s.unknown.length
  const work={...s,ledger:[],weights:{},prices:{},stock:{},starts:{}}
  this.season=valid?seasonActions(work,this.pool):[]
  this.crafts=valid?craftActions(work,this.pool):[]
  this.rescues=valid?rescueRoutes(work,this.pool,this.prices):[]
  this.model={...s,block:this.changedText?'上次讀取失敗，請重新匯入或確認沿用。':s.unknown.length?'請先核對未辨識項目。':!this.pool.length?'沒有詞池。':this.scenario.missing?'缺少 '+this.scenario.missing+' 條權重，暫停推算。請在打造建議補齊，或切換等權對照。':''}
  this.error=validate(this.model)
  this.actions=routes(this.model,this.pool,this.prices)
  this.selected=this.actions.find(a=>a.label===this.chosen)
  if(!this.selected){this.chosen=null;this.selected=this.actions[0]}
  $('forgeTitle').textContent='天工'
  $('forgeLeague').textContent='台服 · '+this.context.league
  navigation(this)
  if(this.page)this.edits=null
  const left=div('fgWork'),card=div('fgCard')
  const controls=new Map()
  const sidePanel=div('fgSide')
  if(this.page===0)this.setup(left,sidePanel,controls)
  if(this.page)left.append(div('fgCompact',s.base+' · 物等 '+s.level+' · 達標 '+done.length+' / '+s.goals.length))
  card.append(small('物等 '+s.level+'　／　'+rarities[s.rarity]),node('h2',s.base),row(node('strong','達標 '+done.length+' / '+s.goals.length),small(s.qualityText||'一般前後綴')))
  const bar=node('progress');bar.max=s.goals.length||1;bar.value=done.length;card.append(bar)
  for(const side of ['P','S']){
   const ms=s.mods.filter(m=>m.side===side)
   card.append(head(sideName[side]+'　'+ms.length+' / '+quota(s)[side]))
   for(const m of ms){
    const hit=done.find(g=>fits(m,g))
    const line=div('fgMod'+(hit?' fgHit':''),small((m.fracture?'破裂 · ':m.lock?'保詞 · ':'')+tag(m)),txt(strength(m)))
    if(controls.has(m))line.append(controls.get(m))
    if(controls.has(hit)){
     line.append(small('已達標 · '+tag(hit)),controls.get(hit))
    }
    card.append(line)
   }
   for(const g of s.goals.filter(g=>g.side===side&&!done.includes(g))){
    const line=div('fgPending',small('待補 · '+tag(g)),txt(g.text))
    if(controls.has(g))line.append(controls.get(g))
    card.append(line)
   }
   if(!ms.length&&!s.goals.some(g=>g.side===side))card.append(small('尚未指定'))
  }
  card.append(head('本次已記帳'),node('strong',ex(this.spent())),small(this.scenario.label+' · '+this.scenario.known+' / '+this.pool.length+' 條有社群資料'))
  if(this.findEquipment&&(this.page||!s.goals.length)&&!this.trail?.length&&this.page!==6&&this.page!==7&&!this.busy&&!this.worker)
   card.append(btn(s.goals.length?'用目標找裝備':'用底材找裝備',()=>this.findEquipment()))
  if(this.sims[0]?.name==='目前實物'&&this.sims[0].sim.rate===1)card.append(small('模擬平均尚需'),node('strong',ex(this.sims[0].sim.mean)))
  if(this.page!==0)card.append(btn('重新貼上實物',()=>{this.page=0;this.draw(true);$('forgePaste').focus()}))
  if(this.page!==0)left.prepend(row(small('按 Ctrl+V 貼入新實物，保留原目標'),btn('重新貼裝',()=>{this.page=0;this.draw(true);$('forgePaste').focus()})))
  if(this.error&&[1,2,3].includes(this.page)&&!(this.page===1&&this.rescues.length))left.append(txt(this.error,'fgWarn'))
  if(this.page===7){
   left.replaceChildren();predictionPage(this,left,card)
  }else if(this.page===6){
   left.replaceChildren()
   if(!this.scout?.matches())this.scout=new Scout(this)
   this.scout.render(left,card)
  }else if(this.page)[null,this.advice,this.costs,this.simulation,this.workshop,this.guide][this.page].call(this,left)
  if(this.trail?.length)left.prepend(div('fgTrial',row(txt('預演第 '+this.trail.length+' 步 · 不寫入原計畫'),btn('退一步',()=>this.exitTrial(true)),btn('結束預演',()=>this.exitTrial()))))
  if(this.page)d.replaceChildren(left,card)
  else{
   const position=d.querySelector('.fgSide')?.scrollTop||0
   sidePanel.append(card)
   d.replaceChildren(left,sidePanel)
   if(!top)sidePanel.scrollTop=position
  }
  if(!top){
   for(const el of d.querySelectorAll('details'))if(opened.includes(el.firstElementChild.textContent))el.open=true
   ;[...d.querySelectorAll('.fgList')].forEach((el,i)=>el.scrollTop=scrollLists[i]||0)
  }
  d.scrollTop=top?0:scroll
 }
 setup(host,sidePanel,controls){
  const s=this.s
  const base=input('搜尋底材',s.base)
  base.setAttribute('list','forgeBases')
  const data=node('datalist');data.id='forgeBases'
  for(const b of this.bases)data.append(new Option(b,b))
  const lv=input('物品等級',s.level);lv.type='number';lv.min=1;lv.max=100
  const reset=(b,l,demo=false,goals=[])=>{
   if(!this.bases.includes(b)||!Number.isInteger(l)||l<1||l>100)return this.message('請從清單選擇底材並填入 1–100 的物等。')
   if(this.confirm!==(b+l+demo)&& (s.mods.length||s.goals.length||s.ledger.length)){
    this.confirm=b+l+demo;return this.message('再按一次會另開計畫，清空原目標與帳本。可先保留畫面紀錄。')
   }
   this.previous=structuredClone(s);this.confirm=null
   this.order=null;this.chosen=null;this.scout=null;this.rescueFirst=null;this.s={...blank(),base:b,level:l,rarity:demo?'rare':manual.querySelector('select').value,prices:s.prices,stock:{...s.stock}};this.prepare()
   this.changedText=null;this.word='';this.side='';this.mode='goals'
   if(demo==='starter'){
    this.s.goals=goals
   }else if(demo==='season'){
    const pick=(group,tier)=>this.pool.find(m=>m.group===group&&m.tier===tier)
    this.s.mods=[pick('IncreasedMana',3),pick('Intelligence',2),pick('ManaRegeneration',3)]
    this.s.goals=[pick('IncreasedMana',1),pick('Intelligence',2)]
    this.s.mods[1]={...this.s.mods[1],lock:true}
    this.page=4;this.art='season';this.artWord=''
   }else if(demo){
    const ids=['IncreasedMana','ItemFoundRarityIncreasePrefix','Intelligence','ItemFoundRarityIncrease','ManaRegeneration']
    this.s.goals=ids.map(id=>this.pool.find(x=>x.group===id&&x.tier===1)).filter(Boolean)
    const essence=this.extra.find(x=>x.essence==='完美心智精髓')
    if(essence)this.s.goals.push(essence)
    this.s.mods=this.s.goals.filter(x=>['Intelligence','ItemFoundRarityIncrease'].includes(x.group)).map(m=>({...m,fracture:m.group==='Intelligence',actual:m.group==='Intelligence'?'+32 智慧':'增加 18% 物品稀有度'}))
   }
   this.change(demo==='starter'?'已套用兩條 T2 目標，可直接換階或補詞。':demo==='season'?'賽季範例 · 智慧已保留，試選其他詞套用標記。':demo?'影片範例已載入 · 價格需另取台服資料。':'新計畫已建立。',true)
  }
  const manual=details('手動設定底材與物等 · '+s.base+'　'+s.level+'　'+rarities[s.rarity],
   grid(labeled('底材',base),labeled('物等',lv),choice('目前稀有度',rarities,s.rarity,v=>{
    if(base.value.trim()!==s.base||lv.valueAsNumber!==s.level)return this.message('按「套用底材並另開計畫」一併套用稀有度。')
    if(s.mods.length&&(v==='normal'||v==='magic'&&['P','S'].some(t=>s.mods.filter(m=>m.side===t).length>craftLimits(s.base,v)[t]))){this.draw();return this.message('請先移除超出空位的詞綴。')}
    s.rarity=v;this.change()
   })),data,row(btn('套用底材並另開計畫',()=>reset(base.value.trim(),lv.valueAsNumber))))
  const paste=node('textarea');paste.id='forgePaste';paste.rows=1;paste.placeholder='遊戲中 Ctrl + Alt + C，在此貼上裝備';paste.maxLength=16000
  paste.setAttribute('aria-label','貼上裝備')
  paste.value=this.changedText||''
  paste.onpaste=e=>{
   const raw=e.clipboardData?.getData('text/plain')
   if(!raw||raw.length>paste.maxLength||!/(稀有度|Rarity)\s*[:：]/i.test(raw))return
   e.preventDefault();this.ingest(raw)
  }
  const pasteBox=div('fgPaste',div('fgImport',paste,btn('辨識並重算',()=>this.ingest(paste.value))),row(
   ...(this.context.currentText?[btn('帶入主窗裝備',()=>this.ingest(this.context.currentText))]:[]),
   ...(this.changedText?[btn('確認沿用原計畫',()=>{this.changedText=null;this.change()})]:[])))
  if(this.offerNew&&this.offerNew===this.changedText)pasteBox.append(btn('用此裝備另開空白計畫（可復原）',()=>this.ingest(paste.value,true),true))
  manual.className='fgBase'
  manual.open=!s.mods.length&&!s.goals.length&&!this.changedText
  host.append(pasteBox,manual)
  if(this.previous)pasteBox.querySelector('.fgRow').append(btn('復原上次匯入／另開',()=>{
   this.order=null;this.chosen=null;this.s=this.previous;this.previous=null;this.changedText=null;this.prepare();this.change()
  }))
  const examples=row(btn('影片戒指範例',()=>reset('憶念之戒',81,true)),btn('賽季重鑄範例',()=>reset('憶念之戒',81,'season')),btn('從零開始 →',()=>this.jump(5)))
  examples.classList.add('fgExamples')
  manual.append(examples)
  if(!s.goals.length&&!s.mods.length&&!this.changedText&&!s.unknown.length&&!this.trail?.length){
   sidePanel.append(starterPlans(this,reset,(b,l)=>forgePool(this.data,b,l)))
  }
  if(s.unknown.length)host.append(txt('未辨識 · 請用「實物」逐條補入，核實無遺漏後確認。','fgWarn'),
   ...s.unknown.map(t=>txt(t)),btn('已核對全部實物詞綴',()=>{if(!s.mods.length)return this.message('請先補入實物。');s.unknown=[];this.change()}))
  const profile=this.gear.profile
  if(profile?.items&&profile.league===this.context.league){
   const links=Object.entries(profile.items).filter(([,x])=>typeof x==='string'&&x.includes(s.base))
   host.append(details('靈鑑 · '+(profile.name||'現有角色')+' · 同底材',small('依本機角色紀錄，請先確認角色及快照時間。'+(profile.received?new Date(profile.received).toLocaleString():'')),
    ...(links.length?links.map(([k,v])=>btn('帶入 '+k,()=>this.ingest(v))):[txt('未見同底材裝備。')])))
  }
  if(profile?.items&&profile.league===this.context.league&&s.goals.length){
   const lines=s.goals.flatMap(g=>(g.parts||[]).map(p=>{
    let idx=0
    return p.label.replace(/#/g,()=>p.bounds[idx++]?.[0]??'#')
   }))
   const target=gearFromText('稀有度: 稀有\n天工試算\n'+s.base+'\n--------\n物品等級: '+s.level+'\n--------\n'+lines.join('\n'),2,this.gear.db)
   if(target){
    const box=details('靈鑑 · 目標與現裝差額',small('以目標詞的下限做局部比較。未列入固定詞、未指定詞、天賦及技能聯動，請勿作為完整面板。'))
    for(const [slot,raw] of Object.entries(profile.items))if(compatible(target,slot)){
     const old=gearFromText(raw,2,this.gear.db,slot)
     if(!old)continue
     const changes=compareEquipment(old,target).flatMap(([,rows])=>rows).filter(r=>r.diff!=null&&r.diff!==0)
     if(changes.length)box.append(head(slotLabel(slot)),...changes.slice(0,10).map(r=>txt(r.label+'　'+(r.diff>0?'+':'')+fmt(r.diff)+(r.unit==='%'?'%':''))))
    }
    if(box.children.length>2)host.append(box)
   }
  }
  const goals=this.mode==='goals',arr=s[this.mode]
  const {bar,remember}=editing(this)
  host.append(bar,small(goals?'先選詞，再選最低 T 級。更高階也算達標。':'選擇實際 T 級。保詞可排除洗掉它的路線，破裂須有實物依據。'))
  if(s.goals.length){
   const a=this.selected,done=satisfied(s.mods,s.goals).length
   const quick=div('fgQuick')
   if(this.error)quick.append(txt(this.error,'fgWarn'))
   else if(done===s.goals.length)quick.append(node('strong','目標已達成 · 停止投入'))
   else if(a){
    quick.append(row(small('下一手'),head(a.label)),
     grid(metric(a.type==='clear'?'安全清位':'本手命中',pct(a.p)),metric('用量成本',ex(a.cost)),metric('失詞風險',pct(a.risk))),
     small((a.cat?'催化假設 ×'+s.mult:this.scenario.label)+' · '+actionBasis(a)))
    if(!a.p&&a.type!=='clear')quick.append(small('此手為過渡步驟，不會直接命中目標。'))
    if(a.risk)quick.querySelector('.fgMetric:last-child').classList.add('fgLoss')
    if(a.cost!=null&&s.budget!=null&&a.cost>s.budget)quick.append(txt('超出剩餘預算','fgWarn'))
   }else quick.append(small(this.rescues.length?'有可比較的補救方式。':'請檢查空位與保詞。'))
   const buttons=row(btn('查看打造建議 →',()=>this.jump(1),true))
   if(this.findEquipment&&!this.trail?.length)buttons.append(btn('用目標找裝備',()=>this.findEquipment()))
   if(!this.error&&done<s.goals.length){
    buttons.append(btn('比較權重',()=>{
     this.jump(1)
     const box=$('forgeInner').querySelector('.fgMethodOdds')
     if(box){box.open=true;box.scrollIntoView({block:'start'})}
    }))
   }
   const protect=s.mods.filter(m=>!m.lock&&!m.fracture&&!m.mark&&!m.forgemark&&s.goals.some(g=>fits(m,g)))
   if(!this.error&&protect.length&&done<s.goals.length)buttons.append(btn('保留已達標詞',()=>{
    remember('mods')
    s.mods=s.mods.map(m=>protect.includes(m)?{...m,lock:true}:m)
    this.order=null;this.chosen=null;this.rescueFirst=null
    this.change('已保留 '+protect.length+' 條達標詞，可在「實物與保詞」逐條取消。',false,true)
   }))
   if(s.goals.some(m=>m.season||m.mark||m.veiled))buttons.append(btn('查看特殊工藝',()=>this.jump(4)))
   quick.append(buttons);sidePanel.append(quick)
  }
  // 同組只代表互斥。換階還要核對方向、來源、詞名和複合詞的每一個交易碼。
  // 這兩種詞的單數階把「一」寫在台服模板中，對應的交易碼與複數階相同。
  const template=m=>m.label.replace(/額外(?:1|一)(?=發弩箭|個投射物)/g,'額外#')
  const family=m=>JSON.stringify([m.side,m.group,!!m.genesis,template(m),m.parts?.map(p=>p.tradeId)])
  const tiered=m=>ordinary(m)||m.genesis
  const title=m=>template(m).replace(/#至#點?|#%的?|#[點層個發]?/g,'').replace(/額外1/g,'額外一').trim()
  const commit=m=>{
   const replace=tiered(m)?arr.findIndex(x=>tiered(x)&&family(x)===family(m)):-1
   const old=arr[replace]
   if(old?.id===m.id)return this.message('已選此階級。')
   if(!allowed(arr.filter((_,i)=>i!==replace),m,goals?craftLimits(s.base):quota(s)))return this.message('空位不足或同組互斥，請移除舊詞或調整稀有度。')
   remember()
   if(old){
    // 手動更正實物階級時保留狀態，但舊階的實際擲值已不適用。
    arr[replace]=goals?{...m}:{...m,lock:old.lock,fracture:old.fracture,desecrated:old.desecrated,crafted:old.crafted}
   }else arr.push({...m})
   this.revise((old?'已換階':'已加入'+(goals?'目標':'實物'))+' · '+tag(m))
  }
  arr.forEach((m,i)=>{
   const line=div('fgAdjust')
   if(goals&&ordinary(m)){
    const same=this.pool.filter(x=>family(x)===family(m)).sort((a,b)=>a.tier-b.tier)
    if(same.length>1){
     const picker=choice('調整階級',Object.fromEntries(same.map(x=>[x.id,'T'+x.tier+' · '+fmt(x.min)+(x.max!==x.min?'～'+fmt(x.max):'')])),m.id,id=>commit(same.find(x=>x.id===id)))
     picker.className='fgTier';line.append(picker)
    }
   }
   line.append(btn('移除',()=>{remember();arr.splice(i,1);this.revise()}))
   if(m.genesis)line.append(div('fgOrigin',small(forgeOrigin(m,s.base))))
   const setFlag=(k,v)=>{remember();arr[i]={...m,[k]:v};this.revise()}
   if(!goals)line.prepend(row(m.mark||m.forgemark||m.bloodforged?small(m.fracture?'破裂':'待重鑄'):check('破裂',!!m.fracture,v=>setFlag('fracture',v)),m.mark||m.season||m.forgemark?small('保留專屬詞'):check('保詞',!!m.lock,v=>setFlag('lock',v))))
   controls.set(m,line)
  })
  const q=input('搜尋詞綴、T 級、精髓或標籤',this.word)
  q.type='search';q.id='forgeFind'
  const list=div('fgList fgTerms')
  const render=()=>{
   list.replaceChildren()
   list.scrollTop=0
   const tier=q.value.match(/T\s*(\d+)/i)?.[1]
   const words=q.value.replace(/T\s*\d+/ig,' ').split(/[,，、/／\s]+/).filter(Boolean).map(keyword)
   const groups=new Map(),fixed=[]
   for(const m of this.all){
    if((goals&&m.genesis)||(this.side&&m.side!==this.side)||m.level>s.level)continue
    const ranked=tiered(m)
    if(tier&&(!ranked||m.tier!==+tier))continue
    const haystack=clean([ranked?sideName[m.side]:tag(m),m.text,ranked?title(m):'',m.tags?.join(' '),m.group,m.genesis?'創生特殊':''].join(' '))
    if(!words.every(word=>haystack.includes(word)))continue
    if(!ranked){fixed.push(m);continue}
    const key=family(m)
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(m)
   }
   let collapse
   for(const [key,terms] of groups){
    const first=terms[0],chosen=arr.find(x=>tiered(x)&&family(x)===key)
    const box=div('fgTerm'),toggle=btn('',()=>{
     const expanded=toggle.getAttribute('aria-expanded')==='true'
     collapse?.()
     if(expanded)return
     const ranks=div('fgRanks')
     ranks.setAttribute('role','group')
     ranks.setAttribute('aria-label',title(first)+'可用階級')
     for(const m of terms.sort((a,b)=>a.tier-b.tier)){
      const b=btn('',()=>commit(m))
      b.dataset.tier=m.tier
      b.setAttribute('aria-pressed',chosen?.id===m.id)
      b.append(node('b','T'+m.tier),node('span',m.text),small(m.genesis?'特殊來源':'權重 '+(m.weight==null?'未知':fmt(m.weight))))
      ranks.append(b)
     }
     box.append(ranks)
     toggle.setAttribute('aria-expanded','true')
     collapse=()=>{ranks.remove();toggle.setAttribute('aria-expanded','false');collapse=null}
     // 長清單中只捲動到剛選取的詞，避免展開在視窗下方。
     list.scrollTop+=box.getBoundingClientRect().top-list.getBoundingClientRect().top-2
     list.scrollIntoView({block:'nearest'})
    })
    toggle.classList.add('fgTermName')
    toggle.setAttribute('aria-expanded','false')
    toggle.append(small(sideName[first.side]+(first.genesis?' · 創生':'')),node('span',title(first)),small(chosen?'換階':'選階'))
    if(chosen)box.classList.add('picked')
    box.append(toggle);list.append(box)
   }
   for(const m of fixed){
    const b=btn('',()=>commit(m))
    b.append(small(tag(m)),node('span',m.text),small('加入'))
    list.append(b)
   }
   if(!groups.size&&!fixed.length)list.append(small('沒有符合的詞綴，請核對物等或調整篩選。'))
  }
  q.oninput=()=>{this.word=q.value;render();highlight()}
  const side=choice('位置',{'':'全部',P:'前綴',S:'後綴'},this.side||'',v=>{this.side=v;render()})
  render()
  const filters=div('fgFilters')
  const highlight=()=>{for(const b of filters.children)b.setAttribute('aria-pressed',b.textContent===q.value)}
  for(const term of ['生命','魔力','移速','混抗','抗性','攻速','精髓']){
   if(this.all.some(m=>clean(m.text+tag(m)).includes(keyword(term))))filters.append(btn(term,()=>{
    this.word=q.value=q.value===term?'':term;render();highlight()
    if(this.word&&list.querySelectorAll('.fgTermName').length===1)list.querySelector('.fgTermName').click()
   }))
  }
  highlight()
  host.append(div('fgSearch',q,side),filters,list)
  if(!s.goals.length&&this.genesis.length)host.append(originGuide(s,this.genesis))
 }

 advice(host){
  const s=this.s,a=this.selected
  const {known,missing,edited,label}=this.scenario
  const toggle=btn(s.equal?'返回社群權重':'切換等權對照',()=>{
   s.equal=!s.equal;this.prepare();this.change('已重新計算本手機率，模擬請重新執行。')
  })
  const source=div('fgWeightSource',div('fgSourceLabel',node('strong',label+' · '+known+' / '+this.pool.length),
   small('Craft of Exile 2 · '+this.data.weightVersion+'　'+(edited?'自訂 '+edited+' 條':this.genesis.length?'排除 '+this.genesis.length+' 條創生特殊詞':'普通詞池'))),toggle)
  host.append(source)
  if(s.goals.length&&satisfied(s.mods,s.goals).length<s.goals.length){
   const best=this.prediction?.rows?.[0]
   host.append(div('fgForecastLink',small(best?.mean!=null?'預估追加 '+ex(best.mean)+' · '+(this.prediction.goal||'整件'):'比較平均支出、失手補救與重買費用'),btn('預測最省路線',()=>this.jump(7),true)))
  }
  if(this.rescues.length)rescuePanel(this,host,this.rescues)
  if(!missing&&s.equal)host.append(small('對照模式只比較相同普通詞池。所有可出階級暫用相同權重，返回社群權重後恢復設定。'))
  if(s.mods.some(m=>m.genesis&&!m.lock&&!m.fracture))host.append(txt('實物有創生特殊詞，若不想失去請先在「實物與保詞」勾選保詞。','fgWarn'))
  if(!s.goals.length){host.append(btn('設定目標',()=>{this.page=0;this.draw(true)},true));return}
  if(!this.error&&!a&&satisfied(s.mods,s.goals).length===s.goals.length){
   const end=div('fgHero',head('目標已達成'),txt('停止投入。若要調整品質，先核對催化劑對現有各詞的影響。'))
   if(/^(Ring|Amulet)$/.test(this.kind))for(const [tag,name] of cats){
    const n=s.mods.filter(m=>m.tags?.includes(tag)).length
    if(n)end.append(small(name+' · '+n+' 條對應標籤，請核實實際加成。'))
   }
   host.append(end)
  }
  else if(!this.error&&!a&&!this.rescues.length)host.append(txt('在目前保詞及來源限制下沒有支援的路線，請先檢視空位或更換起點。','fgWarn'))
  if(a){
   const g=div('fgHero',small('本手建議　／　'+(a.type==='clear'?'騰出空位':'命中缺少目標')),node('h2',a.label),txt(a.reason))
   g.append(grid(metric((a.cat?'催化假設':a.type==='essence'?'指定詞':a.type==='clear'?'安全清位':label)+' · 本手',pct(a.p)),metric('失去達標詞',pct(a.risk)),metric('本手用量成本',ex(a.cost))))
   if(this.actions.some(r=>r.cost==null))g.append(small('尚有路線缺價，無法判斷最便宜方案。'))
   if(a.branches.some(b=>b.remove?.genesis))g.append(txt('本手可能移除創生特殊詞，一般通貨無法補回。','fgWarn'))
   if(a.risk)g.append(txt('有機會移除已達標詞，點擊前請核對。','fgWarn'))
   if(a.branches.some(b=>b.remove))g.append(txt('可能移除（假設等機率） · '+a.branches.map(b=>strength(b.remove)).join('、')))
   const draw=a.branches.length===1?a.branches[0].draw:null
   if(draw)g.append(small('命中權重 '+fmt(draw.hit*draw.sum)+' / 可抽總權重 '+fmt(draw.sum)+' · '+draw.rows.length+' 個可抽階級'))
   else g.append(small(actionBasis(a)))
   if(a.branches.length>1)g.append(branchPanel(a))
   const hits=new Map()
   for(const b of a.branches)for(const {goal,p} of b.draw?.hits||[])hits.set(goal,(hits.get(goal)||0)+p/a.branches.length)
   for(const [goal,p] of hits)g.append(small(tag(goal)+'　'+goal.text+'　'+pct(p)))
   if(!a.p)g.append(small('過渡步驟，這一步不會直接命中目標。'))
   g.append(row(btn('核對本手帳單',()=>{this.order=null;this.page=2;this.draw(true)},true),btn('比較整條路線',()=>{this.page=3;this.draw(true)})))
   host.append(g,oddsPanel(this),small('先避失詞，再依已知單價與本手命中率排序。清位與過渡步另列。每一步由你在遊戲操作，完成後重新複製。'))
   host.append(row(head('可行路線 · '+this.actions.length),btn(s.simple?'展開進階路線':'只看建議',()=>{s.simple=!s.simple;this.save();this.draw()})))
   if(!s.simple){
   const list=div('fgList')
   for(const x of this.actions){
    const b=btn('',()=>{this.stop();this.order=null;this.chosen=x.label;this.sims=[];this.draw(true)},x===a)
    b.append(div('fgRoute',node('span',x.label),small(actionBasis(x))),small((x.type==='clear'?'清位 ':'')+pct(x.p)+' · '+ex(x.cost)+(x.risk?' · 失詞 '+pct(x.risk):'')))
    list.append(b)
   }
   host.append(list)
   }
  }
  if(!a&&!this.error&&satisfied(s.mods,s.goals).length<s.goals.length)host.append(oddsPanel(this))
  if(s.simple&&a)return
  if(this.genesis.length)host.append(originGuide(s,this.genesis))
  if(/^(Ring|Amulet)$/.test(this.kind)){
   const cat=choice('催化劑（20% 品質）',{'':'不用',...Object.fromEntries(cats)},s.catalyst?.tag||'',key=>{
    s.catalyst=key?{tag:key,name:Object.fromEntries(cats)[key]}:null;s.quality=0;this.change()})
   const shortcuts=div('fgFilters')
   for(const [tag,name] of cats)if(s.goals.some(g=>g.tags?.includes(tag)&&!g.essence&&!s.mods.some(m=>fits(m,g)))){
    shortcuts.append(btn(name+' ×5',()=>{
     if(s.catalyst?.tag!==tag)s.quality=0
     s.catalyst={tag,name};s.mult=catalystModel(20).mult;this.chosen=null;this.order=null
     this.change('已套用 20% 品質社群假設，只列出有利的催化路線。',true)
    },s.catalyst?.tag===tag&&s.mult===5))
   }
   host.append(head('品質與預兆'),small('依缺少的目標試算 20% 品質，對應詞權重 ×5，命中率依新分母計算。'),shortcuts,grid(cat,num('已有同類品質 %',s.quality,n=>{s.quality=n||0;this.change()},0,20,1),
    num('假設權重倍率',s.mult,n=>{s.mult=n||1;this.change()},1,100)),
    small('倍率未經官方確認，預設 1 不加權。設定大於 1 才列出有利的催化路線。每 1% 缺口以一顆普通催化劑估，請核對物品適用性。'))
  }
  const eligible=s.mods.filter(m=>!m.veiled&&!m.desecrated&&!m.fracture)
  const intended=eligible.filter(m=>s.goals.some(g=>fits(m,g)))
  const canFracture=!this.error&&s.rarity==='rare'&&eligible.length>=4&&!s.mods.some(m=>m.fracture||m.mark)
  const notes=details('破裂起手與鮮血標記',txt(canFracture?
   '若每條可破裂詞等機率，目前 '+eligible.length+' 條中有 '+intended.length+' 條達標。破裂石命中其中一條的試算為 '+pct(intended.length/eligible.length)+'。未計重買底材。':
   '破裂石需稀有裝備與至少四條可破裂詞。已破裂、特殊標記或辨識不完整時不估機率。'),
   small('比較起手可到「模擬與停損」。打算購買破裂底材時，先在「實物與保詞」選定破裂詞。'))
  for(const m of this.marks)notes.append(txt(m.vial+' → '+m.text+'。會替換指定後綴，請勿選保留詞。'))
  if(this.marks.length)notes.append(small('每件至多一個鮮血標記，重鍛可能轉化為血鍛專屬詞。請到「賽季與工藝」檢視可用材料與重鑄結果。'))
  host.append(notes)
  this.reveal(host)
  const weights=div('fgList')
  const search=input('搜尋權重 · 詞名、階級或 ID',this.weightWord||'')
  search.type='search'
  const filter=()=>{
   this.weightWord=search.value
   const needle=clean(search.value)
   for(const line of weights.children)line.hidden=!line.dataset.term.includes(needle)
  }
  search.oninput=filter
  for(const m of this.pool){
   const ctrl=num(tag(m)+' '+m.text+' · '+(m.reference?'來源 '+m.reference:'缺權重'),m.weight,n=>{
    if(!n||n===m.reference)delete s.weights[m.id];else s.weights[m.id]=n
    this.prepare();this.change('權重更新，已重算。')
   },0.0001,1e6)
   ctrl.dataset.term=clean(tag(m)+m.text+m.id)
   ctrl.querySelector('input').disabled=!!s.equal
   weights.append(ctrl)
  }
  filter()
  const editor=details('進階 · 調整各階相對權重',txt(tip),search,weights,btn('還原社群權重',()=>{s.equal=false;s.weights={};this.prepare();this.change()}))
  if(missing)editor.open=true
  host.append(editor,details('權重與工藝依據',small('普通詞池採 CoE '+this.data.weightVersion+' 社群估計。均勻預兆以共用標籤推算，大幅提升按連抽兩次估算。'),
   ...methodLinks.map(({label,url})=>{const ref=input(label,url);ref.readOnly=true;ref.onclick=()=>ref.select();return labeled(label,ref)})),
   small('同組不能重複。高階／完美：一般加詞與混沌最低詞等 35／50，蛻變與增幅 44／70。整組低於門檻時暫取該組最高可用階。'))
 }
 reveal(host){
  const s=this.s
  const bone=s.bone
  const box=details('褻瀆揭露 · 三選一',txt('部位參考 · '+bone+'。在靈魂之井逐條核對。已滿詞可能替換既有詞，深淵迴響之兆可提供另一次選擇。特殊池權重未知。'))
  const missing=s.goals.filter(g=>!s.mods.some(m=>fits(m,g)))
  if(!this.error&&missing.length===1){
   const estimate=ringReveal(s,this.pool,missing[0],{echo:false})
   if(estimate){
    const echo=ringReveal(s,this.pool,missing[0],{echo:true})
    box.append(head('戒指最後一格 · 舊版樣本推估'),grid(metric('一般詞單抽權重',fmt(estimate.hit)+' / '+fmt(estimate.total)),
     metric('一次揭露',pct(estimate.p)),metric('含一次迴響',pct(echo?.p))),
     small(estimate.reason+'迴響視為獨立重骰。'),txt(estimate.warning,'fgWarn'))
   }
  }
  if(!this.error&&s.rarity==='rare'&&s.level>=40&&s.mods.length===craftLimits(s.base).P+craftLimits(s.base).S-1&&missing.length===1&&!missing[0].essence&&
    !s.mods.some(m=>m.veiled||m.desecrated)&&allowed(s.mods,missing[0],craftLimits(s.base))){
   box.open=true
   box.append(txt('最後一詞可比較：'+bone+' → 靈魂之井揭露。沒有目標時，先確認只有這一條褻瀆詞，再考慮光明之兆 → 無效石。','fgHit'))
  }
  const search=input('篩選揭露選項'),choices=div('fgList'),picked=div('fgRows')
  let list=[]
  const show=()=>{
   picked.replaceChildren(...list.map((m,i)=>row(txt((i+1)+' · '+tag(m)+' '+m.text+'　'+(s.goals.some(g=>fits(m,g))?'符合目標':'未達標'),s.goals.some(g=>fits(m,g))?'fgHit':''),btn('移除',()=>{list.splice(i,1);show()}))))
   choices.replaceChildren(...[...this.veil,...this.pool].filter(m=>clean(m.text+tag(m)).includes(clean(search.value))).slice(0,100).map(m=>btn(tag(m)+' '+m.text,()=>{if(list.length<3&&!list.includes(m)){list.push(m);show()}})))
  }
  search.oninput=show;if(box.open)show();box.append(small('只比對你在遊戲看到的選項，選擇後請重新貼裝。'),picked,search,choices)
  box.ontoggle=()=>{if(box.open)show()};host.append(box)
 }
 spent(){return this.s.ledger.reduce((a,x)=>a+x.total,0)}
 names(){
  const s=this.s
  return [...new Set(['崇高石','神聖石',...(this.scoutNeeds||[]),...this.actions.flatMap(a=>Object.keys(a.needs)),...this.season.flatMap(a=>Object.keys(a.needs||{})),...this.sims.flatMap(x=>Object.keys(x.sim.materials||{})),
   '無效石','混沌石','左旋廢止之兆','右旋廢止之兆','左旋提升之兆','右旋提升之兆',
   ...s.goals.flatMap(g=>g.essence?[g.essence]:[]),...['崇高石','混沌石','富豪石','增幅石','蛻變石'].map(n=>tiers[s.grade]+n),
   ...this.rescues.flatMap(x=>Object.keys(x.needs)),...Object.keys(this.order?.needs||{}),...Object.keys(this.plan?.rows?.[0]?.materials||{}),...(s.supplies||[]),
   '破裂石',...this.marks.map(m=>m.vial),'古老的鎖骨','古老的肋骨','古老的顎骨','深淵迴響之兆','光明之兆'])]
 }
 costs(host){
  const s=this.s
  const names=this.names()
  host.append(row(head('材料單價 · Ex'),...(native?[...((this.order||this.selected)&&!this.busy?[btn('只更新本手',()=>this.price(Object.keys((this.order||this.selected).needs)))]:[]),btn(this.busy?'停止取價':'更新台服價格',()=>this.price(names),true)]:[])),small('以崇高石為基準。手填優先，清空可重取。來源與時間依各筆顯示，掛單不代表成交。'))
  const prices=div('fgList fgPrices')
  for(const name of names){
   const v=this.live[name]
   const field=num(name,s.prices[name]??this.prices[name],n=>{if(n)s.prices[name]=n;else delete s.prices[name];if(!this.trail?.length)this.scout?.invalidate();this.change()},0.000001)
   if(name==='崇高石')field.querySelector('input').disabled=true
   prices.append(div('fgPrice',field,small(s.prices[name]?'手填':name==='崇高石'?'基準幣':v?.source||'待填單價')))
  }
  host.append(prices,head('確認已用材料'),small('重新辨識不會自動扣款。按實際支出記帳，換路線或收尾也可手動補記。'))
  const bill=div('fgBill')
  const log=(label,needs,value)=>{
   if(this.trail?.length)return this.message('請先結束預演，再記入實際消耗。')
   if(value==null||value<=0)return this.message('缺單價，請先輸入實際支出。')
   logCharge(s,{label,needs},value,new Date().toLocaleString('zh-TW'))
   if(s.budget!=null){s.ledger.at(-1).oldBudget=s.budget;s.budget=Math.max(0,s.budget-value)}
   this.order=null
   this.previous=null
   this.change('已記帳 · '+ex(value))
  }
  if(this.order||this.selected){
   const a=this.order?{...this.order,cost:expense(this.order.needs,this.prices)}:this.selected
   if(this.order)bill.append(row(small('已選工藝 · 僅在實際使用後記帳'),btn('取消工藝帳單',()=>{this.order=null;this.draw()})))
   bill.append(txt(a.label),btn('記入本手 '+ex(a.cost),()=>log(a.label,a.needs,a.cost),true))
  }
  const name=input('其他通貨或步驟'),amount=input('實付 Ex')
  amount.type='number';amount.min='0.000001';amount.step='any'
  bill.append(grid(name,amount,btn('補記',()=>{if(name.value.trim()&&amount.validity.valid)log(name.value.trim(),{},amount.valueAsNumber||null)})))
  host.append(bill,row(head('已花 '+ex(this.spent())),...(s.ledger.length?[btn('撤銷末筆',()=>{const last=s.ledger.at(-1);if(last.oldBudget!=null&&s.budget===Math.max(0,last.oldBudget-last.total))s.budget=last.oldBudget;undoCharge(s);this.change()})]:[])))
  for(const line of s.ledger.slice().reverse())host.append(div('fgLine',txt(line.label+' · '+ex(line.total)),small(line.time)))
  if(!s.ledger.length)host.append(small('本計畫尚未記帳。'))
 }
 simulate(compare=false){
  if(this.busy)return this.message('請先停止取價。')
  if(this.worker){this.stop();this.draw();this.message('模擬已停止。');return}
  if(this.error)return this.message(this.error)
  const s=this.s,options={grade:s.grade,directed:s.directed,chaos:s.chaos,trials:500,limit:1000}
  this.sims=[]
  const jobs=[]
  const add=(name,state,opts)=>jobs.push({name,state,options:{...options,...opts}})
  if(compare){
   for(const g of s.goals.filter(g=>!g.essence&&!g.veiled&&!g.mark&&!g.season&&!g.genesis)){
    add('破裂起手 · '+tag(g)+' '+g.text,{...s,rarity:'rare',quality:0,mods:[...s.goals.filter(m=>m.mark),{...g,fracture:true}]},{trials:200})
   }
   if(!jobs.length)return this.message('需要至少一條一般目標詞。')
  }else{
   add('目前實物',s,{first:this.selected?.label})
   if(s.budget!=null)add('預算 '+ex(s.budget),s,{first:this.selected?.label,budget:s.budget})
   add(s.directed?'不使用定向':'允許定向',s,{directed:!s.directed})
   add(s.chaos?'無效石清位':'混沌石換詞',s,{chaos:!s.chaos})
  }
  if(s.revealChance>0&&s.mods.length===craftLimits(s.base).P+craftLimits(s.base).S-1&&!compare)for(const job of jobs)job.options.first=null
  const w=this.worker=new Worker('./forge-worker.mjs',{type:'module'})
  this.message('正在本機推演…');this.draw()
  w.onmessage=({data})=>{
   if(this.worker!==w)return
   if(data.done||data.error){
    this.stop();this.message(data.error||'模擬完成。更改實物、單價或條件後請重新試算。')
   }else this.sims.push(data)
   this.draw()
  }
  w.onerror=()=>{if(this.worker===w){this.stop();this.message('背景試算無法啟動。');this.draw()}}
  w.postMessage({jobs,prices:this.prices,pool:this.pool})
 }
 simulation(host){
  const s=this.s
  const money=(label,k)=>num(label,s[k],n=>{
   s[k]=n
   if(k==='budget')this.change()
   else{delete s[k+'Source'];this.plan=null;resetForecast(this);this.save();this.draw()}
  })
  host.append(head('比較路線 · '+this.scenario.label),small('資料版本 '+this.data.weightVersion+' · '+this.scenario.known+' / '+this.pool.length+' 條有社群權重。模型試算不等於遊戲實測。'),grid(choice('後續通貨',{'0':'普通','1':'高階','2':'完美'},s.grade,v=>{s.grade=+v;this.change()}),
   money('剩餘預算 Ex','budget')),
   row(check('允許定向預兆',s.directed,v=>{s.directed=v;this.change()}),check('用混沌石換詞',!!s.chaos,v=>{s.chaos=v;this.change()})),
   grid(num('最後一詞 · 假設揭露成功率 %',s.revealChance,n=>{s.revealChance=n;this.change()},0,100),
    check('含深淵迴響之兆',!!s.echo,v=>{s.echo=v;this.change()})),
   small('揭露留空即停用。僅剩最後一詞且無褻瀆時，依自填整輪機率（含重骰）試算，失敗計光明之兆與無效石。'),
   small('實物先採所選一手，再集中補接近完成的一側，卡位時清除。替代路線與單破裂起手從頭套用策略。每輪最多 1,000 手，未完成不等於不可能。'),
   row(btn(this.worker?'中止':'模擬 500 次',()=>this.simulate(),true),btn('比較破裂起手',()=>this.simulate(true))))
  for(const {name,sim:r} of this.sims){
   if(r.error){host.append(txt(name+' · '+r.error));continue}
   const box=div('fgHero',head(name),...(!r.wins&&r.timeout===r.trials?[txt(r.trials+' 輪皆未在步數限制內完成。','fgWarn')]:[]),grid(metric('達標 / '+r.trials,r.wins?pct(r.rate):'未觀察到'),metric('成功中位',ex(r.median)),metric('成功 P90',ex(r.p90))),
    small('達標 '+r.wins+' · 超支 '+r.over+' · 無路 '+r.blocked+' · 達步數上限 '+r.timeout))
   if(r.missing.length)box.append(txt('缺價：'+r.missing.join('、')+'。缺價時預算情境無效。','fgWarn'))
   box.append(details('材料用量 · 每輪平均 '+fmt(r.steps)+' 手',small('含未完成輪次，成本不含購底。成功輪次平均 '+ex(r.mean)),
    ...Object.entries(r.materials).map(([k,v])=>txt(k+' × '+fmt(v)))))
   host.append(box)
  }
  host.append(head('買成品或繼續打造'),small('所有欄位單位為 Ex。成品市價、出售估值與已花成本分開。'))
  host.append(grid(money('購入底材','baseCost'),money('成品買價','buy'),money('半成品可售價','resale'),money('成品可售價','sale')))
  if(this.quoteProposal){
   const {key,source,price}=this.quoteProposal
   host.append(row(txt(source),btn('採用為'+(key==='buy'?'成品買價':'底材價'),()=>{
    this.quoteProposal=null;s[key]=price;s[key+'Source']=source;this.plan=null;resetForecast(this);this.save();this.draw()
   })))
  }
  for(const k of ['baseCost','buy'])if(s[k+'Source'])host.append(small((k==='buy'?'成品':'底材')+' · '+s[k+'Source']))
  for(const baseOnly of [true,false]){
   try{
    const {job,omitted}=forgeQuery(s,this.context.league,this.context.db.trade,baseOnly)
    const label=baseOnly?'底材':'成品'
    host.append(row(btn('查'+label+'條件 ↗',()=>{
      if(!window.forgeReview)return go(publicLink(job))
      const link=input('複製後前往台服交易站',publicLink(job));link.readOnly=true
      host.append(link);link.focus();link.select();this.message('已選取交易站網址，可按 Ctrl+C 後貼至瀏覽器。')
     }),
     ...(native&&!omitted.length&&(baseOnly||s.goals.length)?[btn('取'+label+'掛價',()=>this.quote(job,baseOnly))]:[])))
    if(omitted.length)host.append(small('未送查：'+omitted.join('、')+'。請在交易站自行覆核。'))
   }catch{host.append(small('目前無法組成台服查詢，請核對聯盟與底材。'))}
  }
  host.append(small('底材查同名、物等下限及可核對的破裂詞。成品查稀有、未汙染與目標數值下限，合計詞不保證位置、階級及來源。'))
  const r=this.sims.find(x=>x.name==='目前實物')?.sim
  const complete=s.goals.length&&!this.error&&satisfied(s.mods,s.goals).length===s.goals.length
  const remaining=complete?0:r?.rate===1?r.mean:null
  const c=finance({...s,spent:this.spent(),remaining})
  if(r?.spend!=null&&r.rate<1&&r.wins>=25){
   const rebuy=s.restart
   const replacement=rebuy==null?null:(r.spend+(1-r.rate)*rebuy)/r.rate
   host.append(div('fgHero',head('另算 · 超出步數後重買相同起點'),
    small('假設每輪獨立，達上限或無路就放棄。只在至少 25 輪成功時試算。補入每次重買同等起點的淨成本（扣掉殘值）。'),
    money('重買淨額','restart'),metric('含重試的預計追加成本',ex(replacement)),
    small('每輪材料均值 '+ex(r.spend)+'，除以觀察成功率，另計失敗後重買。不自動套入停損。')))
  }
  if(r&&r.rate<1&&r.spend!=null)host.append(txt('每輪平均已投入 '+ex(r.spend)+'（含未完成輪次）。未取得完整均值，暫不據此推薦買賣。','fgWarn'))
  host.append(div('fgHero',grid(metric('估計尚需',ex(remaining)),metric('總投入',ex(c.total)),metric('估計毛利',ex(c.profit))),txt(c.message),
    small('只有本次無預算上限模擬全數達標且價格齊全，才以均值估算。出售金額由你填寫，未扣交易摩擦。')))
 }
 jump(page){
  if(page===6&&this.trail?.length)return this.message('請先結束預演，再比較其他掛單。')
  if((this.page===6||this.page===7)&&page!==this.page&&(this.worker||this.busy))this.stop()
  this.page=page;this.message('');this.draw(true)
  if(page===7&&!this.prediction&&!this.busy&&!this.worker&&!this.model.block&&!this.s.equal&&!this.scenario.edited&&this.s.goals.some(g=>!this.s.mods.some(m=>fits(m,g))))predict(this)
 }
 revealMarkers(){
  const s=this.s,chosen=[],panel=details('核對多標記重鑄結果',small('請先在重鑄台一次揭露全部標記。依進階說明逐一比對，清單僅供核對，不代表機率。'))
  const body=div('fgRows')
  const render=()=>{
   body.replaceChildren()
   const result=revealOptions(s,this.pool,this.seasonPool,chosen)
   for(const m of chosen)body.append(txt('已選 · '+tag(m)+' '+m.text))
   if(chosen.length)body.append(btn('撤銷最後選擇',()=>{chosen.pop();render()}))
   if(result.done){
    body.append(txt('此組合達標 '+satisfied(result.mods,s.goals).length+' / '+s.goals.length+'。請貼上完整實物確認其他詞。','fgHit'),btn('貼上重鑄結果',()=>this.jump(0)));return
   }
   const q=input('搜尋揭露詞'),opts=div('fgList')
   const filter=()=>opts.replaceChildren(...result.rows.filter(m=>clean(m.text+tag(m)).includes(clean(q.value))).map(m=>btn(tag(m)+' '+m.text,()=>{chosen.push(m);render()})))
   q.oninput=filter;filter()
   body.append(head('第 '+(chosen.length+1)+' 條 · '+sideName[result.mark.side]+' '+result.mark.text),q,opts)
   if(!result.rows.length)body.append(txt('無法核對此項，請直接重貼實物。','fgWarn'))
  }
  panel.append(body);panel.ontoggle=()=>{if(panel.open)render()};return panel
 }
 workshop(host){
  const s=this.s,tab=this.art||'season',season=tab==='season'
  const bench=season&&s.mods.some(m=>m.mark||m.forgemark)?methodRules(this.model,this.pool)[0]:null
  const list=season?this.season:this.crafts
  const links=season?seasonLinks:craftLinks
  host.append(row(...[['season','熔星 · 賽季重鑄'],['craft','萬象 · 特殊工藝']].map(([id,title])=>btn(title,()=>{this.art=id;this.artWord='';this.draw(true)},id===tab))))
  if(this.changedText||s.unknown.length){host.append(txt('請先核對貼裝及未辨識的詞綴。','fgWarn'),btn('返回核對',()=>this.jump(0)));return}
  if(season){
   const count=s.mods.filter(m=>m.forgemark||m.mark).length
   host.append(div('fgOrigin',head('熔爐標記與血鍛 · '+count+' 個待處理標記'),
    txt(count?'核對所有標記後再使用重鑄台。完成後請重新貼上進階說明。':'先選擇要替換的詞，標記完成後再重鑄。高階與完美的最低詞等為 35、50。'),
    small('普通標記重鑄為破裂詞，升級標記提升一階。血瓶只替換後綴，每件最多一個鮮血標記。')))
   if(s.mods.some(m=>m.fracture))host.append(txt('已有破裂詞，無法再加熔爐標記。可另開未破裂計畫。','fgWarn'))
   if(count>1)host.append(this.revealMarkers())
   if(this.seasonPool.length){
    const book=details('可查賽季專屬詞 · '+this.seasonPool.length+' 條',small('選擇後列為目標，取得方式在下方。缺少可信權重時不估算機率。'))
    for(const m of this.seasonPool)book.append(btn(tag(m)+'　'+m.text,()=>{
     if(!allowed(s.goals,m,craftLimits(s.base)))return this.message('同組互斥或目標空位不足。')
     s.goals.push({...m});delete s.buy;delete s.sale;delete s.buySource;this.change('已加入賽季目標。')
    }))
    host.append(book)
   }
  }else host.append(div('fgOrigin',head('依實物檢查工藝條件'),txt('先確認材料、保詞與風險。隨機結果請依遊戲畫面核對，汙染等不可逆操作留到最後。')))
  if(!s.mods.length)host.append(row(txt('尚無實物詞綴。貼入裝備後可依位置選詞。'),btn('設定實物',()=>{this.mode='mods';this.jump(0)})))
  const q=input('搜尋工藝、材料或詞綴',this.artWord||'')
  const results=div('fgRows fgRecipes')
  const render=()=>{
   this.artWord=q.value
   const matches=list.filter(a=>clean([a.label,a.reason,a.warning,...Object.keys(a.needs||{}),...(a.choices||[]).map(x=>x.label)].join(' ')).includes(clean(q.value)))
   results.replaceChildren(small('本裝備 · '+matches.length+' 項說明與可選操作'))
   for(const a of matches){
    const needs=a.needs||{},materials=Object.entries(needs)
    const box=details(a.label,txt(a.reason||'請核對遊戲畫面。'))
    if(bench&&a.id===bench.id&&bench.method==='model'){
     box.append(small(bench.reason),node('strong','單標記假設 '+pct(bench.p)+' · 權重 '+fmt(bench.hit)+' / '+fmt(bench.total)),small(bench.warning))
    }
    if(a.warning)box.append(txt(a.warning,'fgWarn'))
    const cost=expense(needs,this.prices)
    if(materials.length){
     const bill=materials.map(([k,n])=>k+' × '+n).join('、')
     box.append(row(txt(bill+'　'+ex(cost)),btn('核對工藝帳單',()=>{this.order={label:a.label,needs};this.jump(2)})))
     if(cost!=null&&s.budget!=null&&cost>s.budget)box.append(txt('本手超過剩餘預算。','fgWarn'))
    }
    const preview=(next,label)=>{
     if(!protectTransition(s,next))return txt('此分支無法確認保詞或空位，請核對後貼裝。','fgWarn')
     const diff=reassess(s,next)
     const line=div('fgOrigin',small(label+' · 達標 '+satisfied(next.mods,s.goals).length+' / '+s.goals.length))
     const fresh=next.mods.filter(m=>!s.mods.some(x=>x.id===m.id&&!!x.forgemark===!!m.forgemark&&!!x.fracture===!!m.fracture))
     for(const m of fresh)line.append(txt((m.fracture?'破裂 · ':'')+tag(m)+' '+m.text))
     if(diff.lost.length)line.append(txt('會失去 '+diff.lost.join('、'),'fgWarn'))
     line.append(btn('預演此結果',()=>{
      this.trail??=[]
      if(!this.trail.length){this.original=this.s;this.oldPrevious=this.previous;this.oldOrder=this.order;this.oldChosen=this.chosen}
      this.previous=null;this.trail.push(this.s)
      this.s={...structuredClone(s),mods:structuredClone(next.mods),rarity:next.rarity,quality:next.quality??s.quality,qualityText:next.qualityText??s.qualityText,catalyst:next.catalyst??s.catalyst,changes:diff}
      this.artWord='';this.order=null;this.prepare();this.change('預演中，尚未改動原計畫。',true)
     }))
     return line
    }
    if(a.next)box.append(preview(a.next,'預計結果'))
    if(a.choices?.length){
     const picks=details('查看 '+a.choices.length+' 種選擇或結果')
     for(const x of a.choices){
      const opt=div('fgLine',txt(x.label))
      if(x.reason)opt.append(small(x.reason))
      if(x.next)opt.append(preview(x.next,'選擇後'))
      picks.append(opt)
     }
     box.append(picks)
    }
    results.append(box)
   }
   if(!matches.length)results.append(txt(q.value?'請換個關鍵字。':'目前沒有符合條件的操作，請先核對底材、稀有度與現有詞。'))
  }
  q.type='search';q.oninput=render;render()
  host.append(q,results,details('規則資料來源',...links.map(({label,url})=>{
   const link=input(label,url);link.readOnly=true;link.onclick=()=>link.select();return labeled(label,link)
  })))
 }
 replanMiss(item,r,net){
  if(this.worker||this.busy||this.page!==7||!r.outcomes||r.firstCost==null)return
  const s=this.s
  if(!protectTransition(s,item))return this.message('無法保證留詞，請改貼實物。')
  this.trail??=[]
  if(!this.trail.length){
   this.original=s;this.oldPrevious=this.previous;this.oldOrder=this.order;this.oldChosen=this.chosen
  }
  this.missFrames??=[]
  this.missFrames.push({level:this.trail.length+1,previous:this.previous,order:this.order,chosen:this.chosen,
   saleBook:this.saleBook,prediction:this.prediction,predictionIndex:this.predictionIndex})
  this.trail.push(s)
  this.previous=null;this.order=null;this.chosen=null
  const next=structuredClone({...s,mods:item.mods,rarity:item.rarity,restart:null,noRebuy:true,
   changes:reassess(s,item),budget:s.budget==null?null:Math.max(0,s.budget-r.firstCost)})
  logCharge(next,r,r.firstCost,'預演 · 首手')
  this.s=next;this.prepare();this.change('已預演骰歪結果。',true)
  this.jump(7)
  // 此狀態的重買價格未知，不能沿用原底材。只轉入這件的售出假設。
  this.saleBook={entries:new Map([[keyFor(next),{manual:net}]]),current:true,unit:this.prices.神聖石>0?'D':'Ex',gross:null}
  if(!this.worker)this.draw()
 }
 exitTrial(back=false){
  if(!this.trail?.length)return
  const frame=this.missFrames?.at(-1)
  if(back&&frame?.level===this.trail.length){
   this.stop();this.s=this.trail.pop();this.missFrames.pop()
   if(!this.trail.length)this.original=null
   this.previous=frame.previous;this.order=frame.order;this.chosen=frame.chosen
   this.prediction=frame.prediction;this.predictionIndex=frame.predictionIndex;this.saleBook=frame.saleBook
   this.page=7;this.prepare();this.message('已返回上一步，預演支出未寫入帳本。');this.draw(true)
   document.querySelector('.fgExit')?.scrollIntoView({block:'start'});return
  }
  if(!back)this.missFrames=[]
  this.s=back?this.trail.pop():this.original
  if(!back)this.trail=[]
  if(!this.trail.length){
   this.previous=this.oldPrevious;this.original=null
   if(this.scoutTrial){this.live=this.scoutLive;this.page=6;this.scoutTrial=false;this.rescueFirst=null}
  }
  this.order=this.trail.length?null:this.oldOrder;this.chosen=this.trail.length?null:this.oldChosen;this.changedText=this.page===6?this.scoutPaste:null;this.prepare();this.change('已返回'+(this.trail.length?'上一步預演':'原計畫')+'。',true)
 }
 calculate(starts){
  if(this.busy)return this.message('請先停止取價。')
  if(this.worker){this.stop();this.draw();return this.message('已取消比較。')}
  const s=this.s
  if(!s.goals.length||this.model.block)return this.message(this.model.block||'請先設定目標。')
  if(!starts&&this.error&&!this.season.some(a=>a.next)&&!this.crafts.some(a=>a.next))return this.message(this.error)
  const w=this.worker=new Worker('./forge-worker.mjs',{type:'module'})
  const options={mode:s.mode||'cheap',modelMarks:!!s.modelMarks,budget:s.budget,restart:s.restart,spent:this.spent()+(s.baseCost||0),sale:s.sale}
  const extras=(options.mode==='season'?this.season:[...this.season,...this.crafts])
   .filter(a=>a.next&&!a.next.mods.some(m=>m.forgemark)&&protectTransition(s,a.next))
   .map(({choices,...a})=>a)
  const startJobs=starts?startOptions(s,this.pool).map(({id,mods,rarity})=>({id,state:{...s,quality:0,mods,rarity}})):null
  if(starts)this.startResults=null
  else this.plan=null
  w.onmessage=({data})=>{
   if(this.worker!==w)return
   this.stop()
   if(data.plan){
    this.plan=data.plan
    s.supplies=[...new Set(data.plan.rows.flatMap(x=>[...x.missing,...Object.keys(x.materials)]))]
    this.save()
   }
   if(data.starts)this.startResults=data.starts
   this.message(data.error||'比較完成，修改條件後請重新比較。');this.draw()
   if(data.plan&&this.page===5)document.querySelector('.fgWork .fgWeightSource')?.scrollIntoView({block:'start'})
  }
  w.onerror=()=>{if(this.worker===w){this.stop();this.message('無法啟動背景比較。');this.draw()}}
  w.postMessage({pool:this.pool,prices:this.prices,plan:{s,options:{...options,extra:extras},startJobs}})
  this.message('正在比較起點與後續操作…');this.draw()
 }
 guide(host){
  const s=this.s,result=this.plan
  const a=this.order?{...this.order,reason:'請先核對工藝條件與結果。',cost:expense(this.order.needs,this.prices)}:this.selected
  const step=nextStep(this.model,a,this.prices)
  if(this.order&&step.page===1)step.page=4
  const move=(name,index)=>btn(name,()=>this.jump(index))
  const bar=div('fgSteps',...['選目標','備料','打造','停損','完成'].map((name,i)=>node('span',name,i===step.stage?'current':'')))
  const now=div('fgHero',bar,head(step.title),txt(step.why))
  if(s.changes?.lost.length)now.append(txt('上手失去 '+s.changes.lost.join('、')+'。已將它們排回待補清單。','fgWarn'))
  if(s.changes?.gained.length)now.append(txt('上手補到 '+s.changes.gained.join('、'),'fgHit'))
  if(step.page===1&&a)now.append(small('本手 '+ex(a.cost)+' · '+(a.type==='clear'?'清位':'命中')+' '+pct(a.p)+' · 失詞 '+pct(a.risk)))
  now.append(row(btn(['設定目標','看本手細節','核對材料','比較買賣','看專屬工藝'][step.page],()=>this.jump(step.page),true),
   check('貼裝後回到引導',!!s.guided,v=>{s.guided=v;this.save()})))
  host.append(now)
  if(!this.trail?.length)host.append(btn('拾璞 · 比較台服半成品',()=>this.jump(6)))
  if(!s.goals.length){
   host.append(head('第一次打造'),txt('1　選擇底材與物等，或在遊戲按 Ctrl + Alt + C 複製現有裝備，回到天工貼上。'),
    txt('2　搜尋詞綴並選最低可接受的階級。已有的好詞可在「實物與保詞」勾選保詞。'),
    txt('3　比較起點，填入材料價格、預算和成品買價，再比較路線。'),
    txt('4　每次只做一手，按實際消耗記帳，重新貼裝後再決定下一步。'),move('我有現成裝備',0))
   return
  }
  if(this.model.block){host.append(txt(this.model.block,'fgWarn'));return}
  const done=!step.left.length&&!this.error
  const money=(label,k)=>num(label,s[k],n=>{s[k]=n;delete s[k+'Source'];this.change()})
  if(this.error)host.append(txt(this.error,'fgWarn'))
  if(!done){
   const options=startOptions(s,this.pool)
   const starts=details('①　挑選底材 · 普通或破裂起手',small('比較同一底材及物等。破裂起點假設只有指定一詞，實際購買前請核對其他詞。佔比取自空白普通詞池，僅供判斷稀有程度。'))
   const totals=[]
   for(const o of options){
    const r=this.startResults?.[o.id],cost=s.starts[o.id]
    const box=div('fgOrigin',txt(o.label),small(o.mod?'普通池佔比 '+pct(o.share):'從蛻變石開始'))
    const line=row(num('起手價 Ex',cost,v=>{s.starts[o.id]=v;this.save();this.draw()}))
    try{
     const {job,omitted}=forgeQuery({...s,mods:o.mods},this.context.league,this.context.db.trade,true)
     if(!o.mod)job.body.query.filters.type_filters.filters.rarity.option='normal'
     if(!omitted.length)line.append(btn('查此起點 ↗',()=>{
      if(!window.forgeReview)return go(publicLink(job))
      const link=input('台服交易網址',publicLink(job));link.readOnly=true;box.append(link);link.select()
     }))
     else box.append(small('無法精確查詢破裂條件，請手動查價。'))
    }catch{box.append(small('交易查詢暫不可用。'))}
    box.append(line)
    if(r){
     const total=r.rate===1&&r.mean!=null&&cost!=null?cost+r.mean:null
     if(total!=null)totals.push({label:o.label,total})
     box.append(small(r.error||('達標 '+pct(r.rate)+' · 含起手 '+ex(total)+(r.missing.length?' · 缺 '+r.missing.join('、'):''))))
    }
    starts.append(box)
   }
   starts.append(btn(this.worker?'取消試算':'試算各種起點',()=>this.calculate(true)),small('各 100 輪，最多 300 手。沿用模擬頁通貨與定向設定。只有全數達標且價格齊全才比較總額。買到後回到第一頁貼裝。'))
   if(totals.length>1){
    const best=totals.sort((a,b)=>a.total-b.total)[0]
    starts.append(txt('可估算的 '+totals.length+' 種起點中較省的是 '+best.label+' · '+ex(best.total),'fgHit'))
   }
   host.append(starts,head('②　衡策 · 比較多步路線'),
    grid(choice('比較方式',modes,s.mode||'cheap',v=>{s.mode=v;this.change()}),money('本輪剩餘 Ex','budget'),money('同起點重買淨額 Ex','restart')))
   if(s.mode==='season')host.append(check('試算單一普通系標記重鑄，假設沿用目前普通詞池權重',!!s.modelMarks,v=>{s.modelMarks=v;this.change()}),
    small('僅估算單個普通、高階或完美標記直接重鑄的情境。血鍛及多標記沒有可靠聯合權重，請逐項核對。'))
   if(s.mode==='merchant')host.append(grid(money('底材實付 Ex','baseCost'),money('估計售價 Ex','sale')))
   host.append(row(btn(this.worker?'停止比較':'比較多步成本',()=>this.calculate(false),true),move('填材料單價',2),move('賽季與特殊工藝',4)),
    small('預算限制單輪。失敗後若重買同樣起點，估算會另外計入重買及重試成本。未知結果請到工藝頁分支預演。'))
   if(result){
    if(result.rows.length){
     const first=result.rows[0]
     host.append(div('fgWeightSource',div('fgSourceLabel',node('strong','比較首列 · '+first.first),small('單輪完成 '+pct(first.rate)+'　／　'+(first.mean==null?'成本待估':'估計追加 '+ex(first.mean))+'　／　'+first.trials+' 輪'))))
    }
    host.append(small(result.message))
    const missing=[...new Set(result.rows.flatMap(x=>x.missing))]
    if(missing.length)host.append(txt('缺價 · '+missing.join('、'),'fgWarn'))
    for(const [i,r] of result.rows.entries()){
     const box=details(r.label,txt(r.reason),
      grid(metric('整輪完成',pct(r.rate)),metric('預計追加',ex(r.mean)),metric('每輪手數',fmt(r.steps))))
     if(i===0)box.open=true
     if(r.warning)box.append(txt(r.warning,'fgWarn'))
     if(s.mode==='merchant')box.append(txt(s.baseCost==null?'尚缺實付底材價。':'估計毛利 '+ex(r.profit)))
     if(r.rate>0)box.append(btn('採用此路線',()=>{
      if(r.special){
       if(!Object.keys(r.needs).length){this.art='season';this.jump(4);return}
       this.order={label:r.first,needs:r.needs};this.jump(2);return
      }
      this.order=null;this.chosen=r.first;Object.assign(s,r.policy);this.save();this.draw()
      this.message('已選 '+r.first+'。後續策略已帶入模擬，實作後請重新貼裝。')
     }))
     host.append(box)
    }
   }
   const selected=result?.rows.find(r=>r.first===(this.order?.label||this.chosen))||result?.rows[0]
   const order=a
   if(order){
    host.append(head('③　購料清單'),small('本手按實際配方，整輪為模擬均量向上取整，均扣除現有庫存。按已用材料記帳時一併扣庫存。'))
    const forecast=selected?.rate>0&&Object.keys(selected.materials).length
    if(forecast)host.append(row(btn('本手',()=>{this.round=false;this.draw()},!this.round),btn('整輪均量',()=>{this.round=true;this.draw()},this.round)))
    const round=forecast&&this.round
    const cart=shopping(round?selected.materials:order.needs,s.stock,this.prices)
    host.append(txt((round?selected.label:order.label)+' · 需另購 '+ex(cart.total)))
    for(const m of cart.rows)host.append(div('fgLine',txt(m.name+' × '+m.count+'　補 '+m.buy+' · '+ex(m.total)),num('庫存 · '+m.name,m.have,n=>{s.stock[m.name]=n||0;this.save();this.draw()},0,1e7,1)))
    host.append(row(move('實際消耗記帳',2),move('貼上打造結果',0)))
   }
  }
  const future=done?0:(result?.rows.find(r=>r.first===(this.order?.label||this.chosen))||result?.rows[0])?.mean
  const total=s.baseCost!=null&&future!=null?s.baseCost+this.spent()+future:null
  host.append(head(done?'完成 · 結算':'④　繼續或停損'),grid(metric('含底總投入',ex(total)),metric('比買成品節省',ex(total!=null&&s.buy!=null?s.buy-total:null)),metric('出售毛利',ex(total!=null&&s.sale!=null?s.sale-total:null))),
   small(done?'以帳本及底材實付結算。請確認所有耗材均已記入。':'按所選路線或排名首列估算。缺價或沒有成功樣本時請先查價或更換起點。'),
   txt(finance({...s,remaining:future,spent:this.spent()}).message),move('填買賣價格與查詢台服',3))
 }
 async quote(job,baseOnly){
  if(this.busy||this.worker)return this.message('請先完成或停止前一項工作。')
  const key=baseOnly?'baseCost':'buy',ticket=this.ticket
  this.busy=true;this.quoteProposal=null;this.draw();this.message('讀取台服掛單…')
  const ask=action=>new Promise((resolve,reject)=>{
   const id=++tradeId
   const receive=({data:m})=>{
    if(m.id!==id)return
    clearTimeout(timer);native.removeEventListener('message',receive)
    if(m.error||m.retry||m.league&&m.league!==job.league)reject(Error(m.error||'聯盟不符或交易站限流。'))
    else resolve(m)
   }
   const timer=setTimeout(()=>{native.removeEventListener('message',receive);reject(Error('行情逾時。'))},26000)
   native.addEventListener('message',receive)
   send({action,id,game:2,league:job.league,...(action==='price'?{op:job.op,body:JSON.stringify(formatQueryBody(job)),sampleOnly:true}:{})})
  })
  try{
   const book=await ask('exchangeValue').then(exchangeBook)
   if(ticket!==this.ticket)return
   const result=listingQuote((await ask('price')).rows||[],'exalted',book)
   if(ticket!==this.ticket)return
   if(!result)throw Error('沒有可換算的掛單，請手填。')
   this.busy=false
   const source='台服 '+job.league+' · '+new Date().toLocaleString('zh-TW')+' · '+result.count+' 位賣家最低掛價中位數 '+ex(result.price)+(result.count<3?' · 樣本少':'')
   this.quoteProposal={key,price:result.price,source}
   this.message('取得參考掛價，請核實後再採用。');this.draw()
  }catch(e){if(ticket===this.ticket){this.busy=false;this.message(e.message+' 未改寫原值。')}}
 }
}
