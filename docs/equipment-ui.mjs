import {Finder} from './finder-ui.mjs'
import {equipmentTarget,canSocket} from './equipment-target.mjs'
import {equipmentQuery} from './equipment-query.mjs'
import {sameTradeIds} from './affixes.mjs'
import {coinChoices,listings} from './finder.mjs'
import {plan} from './analysis.mjs'
import {english} from './locale.mjs'
import {$,button,choices,conditionText,toast,readSetting,store} from './ui.mjs'

const properties={es:'energy_shield',ar:'armour',ev:'evasion_rating',block:'block',dps:'total_dps',
 pdps:'physical_dps',edps:'elemental_dps',crit:'crit',aps:'aps',reload_time:'reload_time',spirit:'spirit',ward:'ward'}
const matching=(s,entry)=>sameTradeIds(s.tradeId,entry.ids)||
 (entry.kind==='property'&&properties[entry.key]&&s.tradeId?.[0]==='item.'+properties[entry.key])
const sockets=()=>[$('socketMin'),$('socketMax')]
function socketRange(){
 const [lo,hi]=sockets()
 const a=lo.value,b=hi.value
 const reversed=a!==''&&b!==''&&lo.valueAsNumber>hi.valueAsNumber
 const invalid=reversed||!lo.validity.valid||!hi.validity.valid
 const label=a===b?a:a&&b?a+' – '+b:a?'≥ '+a:'≤ '+b
 return {invalid,label}
}
const socketId='property.rune_sockets'
const values=id=>Array.from($(id).options,x=>[x.value,x.textContent])
const dual=v=>v.includes('_')
const single=v=>v==='all'||dual(v)?'':v
const extraIds=['ilvl','quality','augmentSockets','corrupted','scope','fracture']

// 同一張表。辨識出的機制、條件組和容差繼續由解析器維護，額外條件與目標只有一份。
export class EquipmentSearch extends Finder {
 constructor(panel,notify,equipment){
  super(panel.picker,notify,equipment)
  this.panel=panel
  this.origins=new Map()
  const clear=button('取消全選',()=>{
   for(const row of this.allRows())row.disabled=true
   this.changed()
  },'link')
  clear.id='uncheckEquipment'
  clear.hidden=true
  $('findConditionsToggle').parentElement.after(clear)
  // 窄窗先排底材及詞綴，再放交易條件，讓階級選單緊鄰新增操作。
  this.narrow=matchMedia('(max-width:810px)')
  this.narrow.addEventListener('change',()=>this.placeTrade())
  this.placeTrade()
  for(const id of ['item','gearHint','mapNote','choice','advanced','mods','reset','pasteHeading']){
   const anchor=document.createComment(id)
   $(id).before(anchor);this.origins.set(id,anchor)
  }
  for(const f of sockets())f.oninput=()=>this.changed()
  $('socketClear').onclick=()=>{this.clearSockets();this.changed()}
  $('findOriginal').onclick=()=>this.select(this.original)
  this.pickerButton=$('addAffix').onclick
  $('findAdd').addEventListener('click',()=>this.showRows())
  for(const [key,id] of [['currency','findCoin'],['status','findStatus'],['listed','findListed']]){
   $(id).addEventListener('change',()=>{
    if(this.source&&values(key).some(([v])=>v===$(id).value)){
     $(key).value=$(id).value
     $(key).onchange()
    }
   })
  }
 }
 clearSockets(){for(const el of sockets())el.value=''}
 placeTrade(){
  const trade=$('findTradeGroup')
  const host=this.narrow.matches&&!this.source?$('finder'):$('equipmentControls')
  if(trade.parentElement===host)return
  if(host.moveBefore)host.moveBefore(trade,null)
  else host.append(trade)
 }
 restoreLayout(){
  if(this.source)this.tradeLayout(false)
  for(const [id,mark] of this.origins)mark.after($(id))
  if($('precisionBox'))$('item').after($('precisionBox'))
  for(const id of extraIds)if($(id)?.closest('label'))$(id).closest('label').hidden=false
  $('addAffix').onclick=this.pickerButton
  this.source=this.original=null
  this.placeTrade()
  $('findOriginal').hidden=true
 }
 tradeLayout(parsed){
  const key='finder.'+(parsed?'parsedTrade':'trade')+'.v1.'+this.index.game
  const trade=$('findTradeGroup')
  trade.open=readSetting(key+'.open',!parsed)!==false
  trade.ontoggle=()=>store(key+'.open',JSON.stringify(trade.open))
 }
 reset(){
  this.restoreLayout()
  this.clearSockets()
  super.reset()
 }
 // 手動貼入同一部位時保留已指定條件。遊戲快查與新物品不繼承上一次的查價。
 draft(){
  if(!this.visible||this.source||!this.target||this.waiting)return
  return {target:this.target,bases:this.bases,custom:this.custom.filter(s=>!s.disabled),
   values:['findBudget','findCoin','findRarity','findListed','findCorrupt','findIdentified','findFracture','findStatus','socketMin','socketMax']
    .map(id=>[id,$(id).value]).filter(([id,v])=>v!==''&&!(id==='findStatus'&&v==='available'))}
 }
 combine(draft){
  if(!draft||draft.target.slot!==this.original.slot||draft.target.name!==this.original.name||
    draft.bases.length&&!draft.bases.includes(this.original))return
  this.select(draft.target,draft.bases)
  if(draft.values.some(([id])=>id.startsWith('socket')))this.clearSockets()
  for(const [id,value] of draft.values)$(id).value=value
  for(const row of draft.custom){
   const entry=this.stats.byId.get(row.tradeId[0])
   if(!entry)continue
   const parsed=[...this.panel.rowMap.keys()].find(s=>matching(s,entry))
   if(!parsed){
    this.custom.push(row)
    $('findRows').append(this.makeRow(row,true))
    continue
   }
   const controls=this.panel.rowMap.get(parsed)
   parsed.disabled=false
   this.panel.enforceUnique(parsed)
   if(parsed.roll&&row.roll)for(const [i,key] of ['min','max'].entries()){
    parsed.roll[key]=row.roll[key]
    controls.fields[i].value=row.roll[key]??''
   }
   if(parsed.options&&row.option!=null){
    parsed.option=row.option
    controls.fields[0].value=String(row.option)
   }
  }
  if(draft.values.length||draft.custom.length)toast(english?'Compatible filters kept for this slot.':'已保留同部位的手動查詢條件。')
 }
 load(sheet,keep=false,draft){
  const original=sheet&&equipmentTarget(this.index,sheet)
  const same=keep&&this.source&&this.original===original
  if(!same){
   this.clearRestore?.()
   this.reset()
  }
  if(!original)return !sheet
  const previous=this.target,bases=this.bases,baseOpen=$('findBases').open
  this.attach(sheet)
  const wide=sheet.preset?.filters?.searchRelaxed
  this.select(same?previous:wide?.category&&!wide.disabled?original.slot.target:original,same?bases:undefined)
  if(same){
   $('findBases').open=baseOpen
   for(const [key,v] of this.retained)$(key).value=v
   this.refreshTiers()
   this.changed()
   return true
  }
  const f=sheet.preset?.filters
  if(!original.name){
   let rarity=''
   try{rarity=plan(sheet,'標準模式').body.query.filters.type_filters?.filters.rarity?.option||''}catch{}
   $('findRarity').value=rarity
  }
  $('findCorrupt').value=$('corrupted')?.value||''
  $('findListed').value=$('listed').value
  $('findFracture').value=this.panel.fracture||''
  if(!$('sockets').hidden&&f?.augmentSockets&&!f.augmentSockets.disabled)$('socketMin').value=f.augmentSockets.value
  this.combine(draft)
  $('findBases').open=false
  this.refreshTiers()
  this.changed()
  return true
 }
 attach(sheet){
  if(!this.source)this.tradeLayout(true)
  this.retained=['findCoin','findStatus','findRarity'].map(id=>[id,$(id).value])
  this.source=sheet
  this.placeTrade()
  this.original=equipmentTarget(this.index,sheet)
  $('equipmentSource').append($('item'),$('gearHint'),$('mapNote'))
  if($('precisionBox'))$('item').after($('precisionBox'))
  $('equipmentExtra').append($('choice'),$('advanced'))
  $('equipmentStats').append($('mods'))
  $('clear').before($('reset'))
  $('itemButtons').append($('pasteHeading'))
  for(const id of ['augmentSockets','corrupted','scope','fracture']){
   const el=$(id)
   if(el)el.closest('label').hidden=true
  }
  $('advanced').hidden=!$('extra').querySelector('label:not([hidden])')
  if(!$('advanced').hidden)$('advanced').open=true
  $('addAffix').onclick=()=>$('findAdd').click()
  const opts=values('currency')
  choices($('findCoin'),[...opts,...coinChoices(this.index.game).filter(([id])=>!opts.some(([k])=>k===id))],$('currency').value)
  choices($('findStatus'),values('status'),$('status').value)
 }
 select(t,bases){
  if(this.source&&(!t||t.slot!==this.original.slot||t!==this.original&&(t.name||this.original.name))){
   const coin=single($('findCoin').value),status=$('findStatus').value
   this.restoreLayout()
   choices($('findCoin'),coinChoices(this.index.game),coin)
   choices($('findStatus'),listings(this.index.game),status||'available')
   toast('已換裝備，移除原物品專屬條件。')
  }
  const hasSockets=t&&canSocket(t,this.index.game)
  $('sockets').hidden=!hasSockets
  if(!hasSockets)this.clearSockets()
  $('findOriginal').hidden=!this.original||t===this.original
  if(this.source&&$('scope')){
   const exact=t.kind!=='category'||bases?.length>1
   $('scope').value=exact?'exact':'wide'
   this.source.preset.filters.searchRelaxed.disabled=exact
  }
  super.select(t,bases)
 }
 allRows(){return this.source?[...this.panel.rowMap.keys(),...this.custom]:this.custom}
 findRow(entry){
  if(!entry)return
  if(!this.source)return super.findRow(entry)
  return this.allRows().find(s=>matching(s,entry))
 }
 add(entries,opts={}){
  const rest=[]
  let focus
  for(const e of entries){
   if(e.id===socketId){$('sockets').open=true;focus=$('socketMin');continue}
   const row=this.findRow(e)
   if(!row||this.custom.includes(row)){rest.push(e);continue}
   row.disabled=false
   this.panel.enforceUnique(row)
   const c=this.panel.rowMap.get(row)
   const box=c.row.closest('details')
   if(box)box.open=true
   focus??=c.fields[0]||c.ck
  }
  if(rest.length)super.add(rest,opts)
  if(focus){
   this.showRows();this.changed()
   focus.scrollIntoView({block:'nearest'});focus.focus({preventScroll:true})
  }
 }
 changed(){
  const range=socketRange()
  $('socketBrief').textContent=range.invalid?'請檢查指定條件的數值。':range.label||'不限'
  if(this.source){
   this.panel.sync()
   for(const k of ['quality','ilvl']){
    const el=$(k),other=this.custom.find(s=>s.tradeId[0]==='property.'+k&&!s.disabled)
    if(el?.closest('label')){
     const group=el.closest('#precisionBox')||el.closest('label')
     group.hidden=!!other
    }
   }
  }
  super.changed()
  if(this.source){
   if($('tolerance'))$('findSummary').append(' · 容差 '+$('tolerance').value+'%')
   if($('preset')&&$('preset').value!=='filters.preset_pseudo')$('findSummary').append(' · '+$('preset').selectedOptions[0].textContent)
   if(!$('sockets').hidden&&this.source.item?.augmentSockets?.current!=null)
    $('sockets').title='原裝插槽 '+this.source.item.augmentSockets.current+' · 上下限填相同數字可限定洞數'
  }else{
   $('sockets').removeAttribute('title')
  }
  const count=this.allRows().filter(s=>!s.disabled).length
  $('findConditionsCount').textContent=count||''
  $('uncheckEquipment').hidden=!count
 }
 get summary(){
  const rows=super.summary
  if(!$('sockets').hidden){
   const {label}=socketRange()
   if(label)rows.unshift('符文插槽 '+label)
  }
  if(this.source){
   rows.push(...Array.from($('mods').querySelectorAll('.mod.selected'),conditionText))
   for(const id of ['ilvl','quality','socketNumber','linkedSockets','whiteSockets']){
    const el=$(id)
    if(el?.value&&!el.closest('label[hidden],#precisionBox[hidden]'))rows.push((el.closest('label')?.firstChild.textContent||'品質')+' '+el.value)
   }
  }
  return rows
 }
 get sheet(){
  const target=super.sheet
  if(!target||!this.source)return target
  return {...this.source,...target,source:this.source,item:this.source.item,simple:this.source.simple,
   targetTitle:target.name,searchBase:target.base,searchSlot:target.category}
 }
 searchOptions(){
  const o=super.searchOptions()
  o.status||='available'
  o.currency=single(o.currency)
  if(!$('sockets').hidden){
   const [min,max]=sockets().map(i=>i.value)
   if(min!==''||max!=='')o.rows=[...o.rows,{tradeId:[socketId],roll:{min,max}}]
  }
  return o
 }
 query(league){
  if(!$('sockets').hidden&&socketRange().invalid)$('sockets').open=true
  const search=super.query(league)
  if(!this.source)return search
  const o=super.searchOptions()
  const original=this.panel.query(league,{...o,rarity:o.rarity||'any'})
  if(this.source.unique&&!original.body.query.filters.type_filters?.filters?.rarity){
   const group=search.body.query.filters.type_filters
   if(group){delete group.filters.rarity;if(!Object.keys(group.filters).length)delete search.body.query.filters.type_filters}
  }
  // 引擎只支援原物品的最低插槽。以表單的完整範圍取代，包含清空和零洞。
  if(!$('sockets').hidden){
   const group=original.body.query.filters.equipment_filters
   if(group){delete group.filters.rune_sockets;if(!Object.keys(group.filters).length)delete original.body.query.filters.equipment_filters}
  }
  const job=equipmentQuery(original,search)
  if(this.custom.some(s=>!s.disabled&&s.tag==='property')){
   for(const part of [job,...(job.parts||[])])part.finder=true
  }
  return job
 }
}
