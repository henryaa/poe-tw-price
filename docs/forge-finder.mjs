// 裝備查詢只記交易條件。轉入天工時依實際底材重建單詞，合計只能作參考。
import {$,button,node,toast,choices} from './ui.mjs'
import {international} from './realm.mjs'
import {forgePool} from './forge-pool.mjs'
import {listingState} from './forge-listing.mjs'
import {validate} from './forge-engine.mjs'
import {div,btn,small,txt,head,row,grid,tag,input} from './forge-controls.mjs'
import {extraRow} from './affixes.mjs'

const alias={
 pseudo_increased_movement_speed:'MovementVelocity',pseudo_total_life:'IncreasedLife',
 pseudo_total_mana:'IncreasedMana',pseudo_total_chaos_resistance:'ChaosResistance',
 pseudo_total_fire_resistance:'FireResistance',pseudo_total_cold_resistance:'ColdResistance',
 pseudo_total_lightning_resistance:'LightningResistance',pseudo_total_strength:'Strength',
 pseudo_total_dexterity:'Dexterity',pseudo_total_intelligence:'Intelligence'
}
const fields=['findRarity','findCoin','findBudget','findCorrupt','findFracture','findStatus','findListed','socketMin','socketMax','findIdentified']
const code=m=>m.side+m.tier
export function forgeOptions(pool,stat,pick){
 const id=stat.tradeId[0],group=alias[id.replace(/^pseudo\./,'')]
 const items=pool.filter(m=>m.parts.length===1&&(group?group===m.group:
  stat.tradeId.includes(m.tradeId)&&m.tradeId.startsWith('explicit.'))).sort((a,b)=>a.tier-b.tier)
 const min=stat.roll?.min
 const matches=items.filter(m=>pick?pick===code(m)&&m.min===min:m.min===min)
 return {items,selected:matches.length===1?matches[0]:null,reference:!!group}
}
export function finderGoals(goals,stats){
 const rows=[],omitted=[]
 for(const g of goals){
  const entry=stats.byId.get(g.tradeId)
  if(g.essence||g.veiled||g.season||g.mark||g.genesis||g.forgemark||g.parts?.length!==1||
   !entry?.numeric||entry.kind!=='explicit'||entry.ids.length!==1||!Number.isFinite(g.min)||g.min<0){
   omitted.push(g.text);continue
  }
  const existing=rows.find(r=>r.entry.id===entry.id)
  if(existing){existing.min+=g.min;existing.tier=null;existing.name+=' ＋ '+g.text;continue}
  rows.push({entry,min:g.min,tier:code(g),name:g.text})
 }
 return {rows,omitted}
}
function showTransfer(panel){
 // 匯入與回填只是暫時覆蓋原頁，尚未套用時不應顯示原頁已選取。
 $('forgeTabs').querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false')
 $('forgeInner').replaceChildren(panel)
 $('forgeInner').scrollTop=0
}
function snapshot(f){
 return {market:f.market,target:f.target,bases:f.bases,custom:f.custom.slice(),lastRarity:f.lastRarity,
  source:f.source,values:fields.map(id=>$(id).value)}
}
function applySearch(f,data){
 f.reset()
 if(data.source)f.attach(data.source)
 f.select(data.target,data.bases)
 for(const [i,id] of fields.entries())$(id).value=data.values[i]??''
 f.refreshTiers()
 f.lastRarity=data.lastRarity
 for(const stat of data.custom){
  f.custom.push(stat)
  $('findRows').append(f.makeRow(stat,true))
 }
 f.showRows();f.changed()
}
const permitted=ctx=>!international&&ctx.game===2&&ctx.market
export function connectForge(finder,forge,results,state,showFinder){
 let saved
 const start=button('帶入天工',()=>transfer(), 'chip')
 start.id='findToForge'
 const undo=button('復原原搜尋',()=>{
  if(saved?.market!==state().market)return
  applySearch(finder,saved);saved=null;undo.hidden=true
 },'link')
 undo.id='findRestore'
 const tools=div('fgFinderTools',start,undo)
 $('findAdd').before(tools)
 function sync(){
  tools.hidden=!permitted(state())||!!finder.target?.name
  undo.hidden=!saved||saved.market!==state().market
 }
 // 換物品後，舊快照的詞綴已與目前解析器無關，無法再混用。
 finder.clearRestore=()=>{saved=null;sync()}
 sync()
 const visibility=new MutationObserver(sync)
 visibility.observe($('finder'),{attributes:true,attributeFilter:['hidden']})
 visibility.observe($('findRarity'),{attributes:true,attributeFilter:['disabled']})
 const contextOK=ctx=>ctx.market===state().market&&ctx.league===state().league&&forge.dialog.open&&forge.s&&forge.data&&forge.context.market===ctx.market&&forge.context.league===ctx.league
 async function transfer(listing){
  const ctx=state(),target=finder.target
  if(!permitted(ctx)||!finder.visible||!target||finder.waiting)return toast('請先從清單選擇裝備部位或底材。')
  if(target.name||$('findRarity').value==='unique')return toast('傳奇不適用一般詞綴打造。')
  const active=finder.allRows().filter(x=>!x.disabled&&x.tradeId?.length)
  const bases=finder.bases.length?finder.bases:finder.index.targets.filter(t=>t.kind==='base'&&t.slot===target.slot)
  if(listing)$('detail').close()
  await forge.open()
  if(!contextOK(ctx))return
  const candidates=[...new Set(bases.map(t=>t.base).filter(b=>forge.bases.includes(b)))]
  let actual
  if(listing){
   const base=candidates.find(b=>[listing.item.base,listing.item.baseType].includes(b))
   try{
    actual=listingState(listing.item,forge.data,forge.special,base)
    if(actual.block)throw Error(actual.block)
   }catch(e){forge.message('未帶入掛單，保留原計畫。'+e.message);return}
  }
  if(!candidates.length)return forge.message('此部位沒有可用的打造底材，原計畫未變更。')
  const select=node('select'),level=input('試算物等')
  select.setAttribute('aria-label','打造底材')
  const existing=forge.s
  const base=actual?.base||(candidates.length===1?candidates[0]:'')
  choices(select,[['','請選擇單一打造底材'],...candidates.map(b=>[b,b])],base)
  const filter=active.find(x=>x.tradeId.includes('property.ilvl'))?.roll
  level.type='number';level.min=1;level.max=100
  level.value=actual?.level??filter?.min??filter?.max??(base===existing.base&&(existing.mods.length||existing.goals.length)?existing.level:84)
  select.disabled=level.disabled=!!actual
  const rows=div('fgRows'),editor=div('fgWork fgBridge',row(head(actual?'用這件掛單預演':'從裝備查詢帶入'),btn('取消',()=>forge.close())),
   grid(div('',small('底材'),select),div('',small('物品等級'),level)),
   small(actual?'依掛單實物預演，不會寫入計畫或帳本。':'可調整試算物等。合計以單條一般詞對照，上限、預算及交易限制只留在裝備查詢。'),rows)
  const price=listing?.price
  const exRate=listing?.currency==='exalted'?1:listing?.currency==='divine'?(existing.prices.神聖石||forge.live.神聖石?.price):null
  const cost=Number.isFinite(price)&&price>0&&Number.isFinite(exRate)&&exRate>0?price*exRate:null
  if(actual&&price>0)editor.insertBefore(txt('掛價 '+price+' '+(({exalted:'Ex',divine:'D',chaos:'C'})[listing.currency]||listing.currency)+
   (cost?' · 試算底價 '+cost.toLocaleString('zh-TW')+' Ex':' · 缺少換算，未填入底價。')),rows)
  showTransfer(editor)
  const render=()=>{
   const b=select.value,l=level.valueAsNumber
   rows.replaceChildren()
   if(!b||!Number.isInteger(l)||l<1||l>100){rows.append(txt('請確認底材及物等 1–100。'));return}
   const pool=forgePool(forge.data,b,l),picks=[],skip=[]
   for(const stat of active){
    if(stat.tradeId[0]==='property.ilvl')continue
    const {items,selected,reference}=forgeOptions(pool,stat,finder.tierPicks.get(stat)?.min)
    if(!items.length){skip.push(stat.text);continue}
    const field=node('select')
    field.setAttribute('aria-label',stat.text+' 目標階級')
    choices(field,[['','不帶入 · 選 T 級'],...items.map(m=>[m.id,tag(m)+' · '+m.text])],selected?.id||'')
    const range=stat.roll?.min!=null?' ≥ '+stat.roll.min:''
    rows.append(div('fgMethod',small(stat.text+range+(reference?' · 單條參考':'')+(!selected?' · 請選階級':'')),field))
    picks.push(()=>items.find(m=>m.id===field.value))
   }
   if(skip.length)rows.append(txt('只留在裝備查詢 · '+skip.join('、'),'fgWarn'))
   const keep=b===existing.base&&l===existing.level&&!forge.changedText&&!existing.unknown.length&&!actual
   if(!actual)rows.append(small(keep?'保留實物和帳本，替換原目標。':'另開試算計畫，原計畫可用「復原上次匯入／另開」取回。'))
   const commit=()=>{
    if(!contextOK(ctx)||forge.s!==existing)return
    const goals=picks.map(p=>p()).filter(Boolean)
    if(!goals.length&&picks.length)return forge.message('請先為至少一條搜尋詞選擇 T 級。')
    const next=keep?{...existing}:forge.emptyPlan(b,l)
    if(actual){
     Object.assign(next,actual)
     if(cost){next.baseCost=cost;next.baseCostSource='台服掛價預演，請依實付調整'}
    }
    next.goals=goals
    for(const key of ['buy','buySource','sale','saleSource','predictId','changes','revealChance'])delete next[key]
    const issue=goals.length&&validate(next)
    if(issue)return forge.message(issue)
    if(actual){
     forge.original=existing;forge.trail=[existing];forge.oldOrder=forge.order;forge.oldChosen=forge.chosen;forge.oldPrevious=forge.previous
     forge.previous=null
    }else forge.previous=structuredClone(existing)
    forge.order=forge.chosen=forge.scout=forge.rescueFirst=forge.changedText=null
    forge.s=next;forge.mode='goals';forge.page=0;forge.word=forge.side='';forge.prepare()
    forge.change('已帶入 '+goals.length+' 條目標。'+(actual?'掛單預演，請另核對買價。':''),true)
   }
   rows.append(btn(actual?'預演掛單':picks.length?'套用打造目標':'只帶入底材',commit,true))
  }
  select.onchange=level.oninput=render;render()
 }
 results.forgeButton=(listing,query)=>{
  const ctx=state()
  if(!permitted(ctx)||!ctx.finding||query?.league!==ctx.league||!['rare','稀有'].includes(listing.item?.rarity?.toLowerCase()))return
  return button('帶入天工預演',()=>transfer(listing),'chip')
 }
 forge.findEquipment=async()=>{
  const ctx=state(),s=forge.s
  if(!permitted(ctx)||forge.trail?.length)return
  try{
   await finder.prepare(ctx.market)
   if(!contextOK(ctx)||s!==forge.s)return
   const targets=finder.index.targets.filter(t=>t.kind==='base'&&t.base===s.base)
   if(targets.length!==1)return forge.message('無法唯一對應交易底材，保留原搜尋。')
   const target=targets[0],{rows,omitted}=finderGoals(s.goals,finder.index.stats)
   const panel=div('fgWork fgBridge',row(head('把打造目標帶回裝備查詢'),btn('取消',()=>forge.draw(true))),
    txt(s.base+' · 稀有 · 未汙染'),small('依選定階級下限搜尋，同碼數值合計。交易站只比數值，請核對實際階級、來源與空位。'))
   for(const r of rows)panel.append(div('fgLine',txt(r.name),node('strong','≥ '+r.min)))
   if(omitted.length)panel.append(txt('未帶入特殊或無法精確對應的詞 · '+omitted.join('、'),'fgWarn'))
   if(finder.target)panel.append(small('套用後可復原原搜尋。預算與上架條件可在裝備查詢調整。'))
   panel.append(btn(rows.length?'套用至裝備查詢':'只搜尋此底材',()=>{
    if(!contextOK(ctx)||forge.s!==s)return
    saved=finder.target?snapshot(finder):null
    const values=['rare','','','false','','available','']
    const custom=rows.map(r=>{const stat=extraRow(r.entry);stat.roll.min=r.min;return stat})
    applySearch(finder,{values,target,bases:[target],custom,lastRarity:''})
    for(const [i,r] of rows.entries()){
     const controls=finder.rowMap.get(custom[i])
     if(!r.tier||!controls.list?.some(t=>t.code===r.tier&&t.min===r.min))continue
     const sel=controls.bounds?.querySelector('[data-edge=min]')
     if(sel){sel.value=r.tier;sel.onchange()}
    }
    forge.close();showFinder();sync()
   },true))
   showTransfer(panel)
  }catch(e){forge.message(e.message)}
 }
}
