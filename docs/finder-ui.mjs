import {$,button,choices,conditionText,native,node,readSetting,showDialog,store,toast} from './ui.mjs'
import {StatRows} from './filters.mjs'
import {inMarket,international} from './realm.mjs'
import {tierRanges} from './tiers.mjs'
import {affixKinds,extraRow,sameTradeIds} from './affixes.mjs'
import {ages} from './analysis.mjs'
import {coinChoices,corruptions,finderIndex,finderStats,findQuery,findTargets,identificationStates,listings,quickStats,rarities,targetName} from './finder.mjs'

// 依部位代碼選圖，兩代各取前十二個可用部位。文字仍由原按鈕負責翻譯與朗讀。
const slotIcons={
  'armour.boots':'M4 3h10l-1 9 3 2 4 1q2 1 1 5H10l-2-1v1H3v-5l2-4zM5 7h8M4 16l7 1h10M10 10h3',
  'accessory.ring':'M7 5l2-3h6l2 3-5 5zM7 5h10M8 8a7.5 7.5 0 1 0 8 0M7.5 12q-1 3 1 5',
  'accessory.amulet':'M2 3q2 7 8.5 8M22 3q-2 7-8.5 8M6 3q1 4 6 6 5-2 6-6M12 9l5 6-5 7-5-7zM12 14v2.5',
  'armour.gloves':'M8 21v-4l-5-7q0-3 3-1l2 2V5a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6l-3 4v4zM8 17h9',
  'armour.helmet':'M4 11V9a8 7 0 0 1 16 0v2l1 9-6 2v-9l5-2M4 11l5 2v9l-6-2zM4 8l8 2 8-2M12 3v13',
  'armour.chest':'M8 2q4 5 8 0l5 2q-4 5 0 8l-4 8-5 2-5-2-4-8q4-3 0-8zM5 10l7 3 7-3M12 8v5M7 16l5 2 5-2',
  'accessory.belt':'M8 8 2 6v9l6 2m8-9 6-2v9l-6 2M8 7h8v11H8zM12 12.5h5M5 11v.5',
  'armour.shield':'M12 2q4 3 9 3 0 12-9 17Q3 17 3 5q5 0 9-3zM12 6l4 5-4 6-4-6z',
  'weapon.bow':'M3 2c0 4 6 1 9 5s3 9 0 12-9 0-9 3V2M4 12h18l-4-4m4 4-4 4',
  'weapon.crossbow':'M2 12Q5 5 12 7q7-2 10 5L12 16zM10 16v6h4v-6M12 13V2m-3 3 3-3 3 3',
  'weapon.wand':'m3 19 10-9 2 2-10 9zM17 2l1 4 4 1-4 1-1 4-1-4-4-1 4-1zM7 3v4M5 5h4m10 10v4m-2-2h4',
  'weapon.spear':'M3 21 16 8m-5 3 3-6 8-3-3 8-6 3zM8 12l4 4',
  'weapon.sceptre':'M3 19l9-10 3 3-10 9zM9 9l6 6M12 7l1-5 3 3 5-2-2 5 3 3-5 1z',
  'weapon.twosword':'M8 12 17 3l5-1-1 5-9 9M6 10l8 8M9 15l-5 5M2 18l4 4'
}
function slotButton(slot,select){
  const b=button(slot.label,select,'chip')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',slotIcons[slot.code])
  svg.append(path)
  b.prepend(svg)
  return b
}
const current=id=>$(id).selectedOptions[0]?.textContent
const recentLimit=5
const describe=t=>t.kind==='category'?'所有底材':t.kind==='unique'?'傳奇 · '+(t.base||'所有底材'):'底材 · '+t.slot.label
let dataPromise
export function finderData(){
  return dataPromise??=fetch(new URL('./data/finder.json',import.meta.url)).then(r=>{
    if(!r.ok)throw Error()
    return r.json()
  }).catch(()=>{dataPromise=null;throw Error('裝備清單暫時無法載入，請重試。')})
}

function removeBase(t,remove){
  const b=button(t.base+' ×',remove,'chip')
  if(t.ref)b.dataset.english=t.ref+' ×'
  b.setAttribute('aria-label','移除'+t.base)
  return b
}

export class Finder extends StatRows {
  constructor(picker,notify,equipment){
    super()
    this.equipment=equipment
    this.picker=picker
    this.notify=notify
    this.rowMap=new Map()
    this.custom=[]
    this.visible=false
    this.scroll=0
    const input=$('findName')
    input.oninput=e=>{if(!e.isComposing)this.suggest()}
    input.oncompositionend=()=>this.suggest()
    input.onfocus=input.onclick=()=>{
      if($('findChoices').hidden&&(input.value||this.target?.kind==='category'))this.suggest(true)
    }
    input.onkeydown=e=>this.key(e)
    document.addEventListener('pointerdown',e=>{
      if(!this.visible||e.target===input||$('findChoices').contains(e.target))return
      this.closeList()
    })
    $('findSlot').onchange=()=>this.select(this.index.slots.get($('findSlot').value)?.target)
    $('removeTarget').onclick=()=>this.select(this.target.slot.target)
    $('pickBases').onclick=()=>this.openBases()
    $('findBases').ontoggle=()=>{if(!$('findBases').open)this.closeList()}
    $('findConditionsToggle').onclick=()=>this.showConditions($('findConditions').hidden)
    $('findRows').addEventListener('change',e=>{
      if(e.target.type==='checkbox'&&e.target.checked)this.remember([e.target.value])
    },{capture:true})
    $('findAdd').onclick=()=>this.picker.open(null,this.index.game,this.allRows(),{
      index:this.stats,commit:entries=>this.add(entries),ranges:this.ranges,
      target:this.target.slot.label+' · '+(this.bases.length?this.bases.map(b=>b.base).join('、'):this.target.base||'所有底材')+
        (this.source?.base&&!this.target.base?' · 原裝 '+this.source.base:''),
      canTier:entry=>!!this.ranges?.(extraRow(entry))
    })
    $('findBudget').oninput=()=>this.changed()
    for(const id of ['findStatus','findCoin','findListed','findCorrupt','findIdentified','findFracture'])$(id).onchange=()=>this.changed()
    $('findRarity').onchange=()=>{this.refreshTiers();this.changed()}
    $('findOptions').ontoggle=()=>$('findOptions').querySelector('summary span:last-child').textContent=$('findOptions').open?'收合':'調整'
  }
  showConditions(show){
    $('findConditions').hidden=!show
    $('findConditionsToggle').setAttribute('aria-expanded',String(show))
  }
  showRows(){
    this.showConditions(true)
    $('findPicked').open=true
  }
  async prepare(market){
    if(market===this.market)return
    const index=finderIndex(market.game,await finderData(),market.db.trade)
    this.market=market
    this.index=index
    this.recentKey='finder.recent.v1.'+index.game
    for(const [id,section] of [['findSuggested','suggested'],['findRecent','recent'],['findTradeGroup','trade'],['findSlots','slots'],['findDemos','demos']]){
      const panel=$(id),key='finder.'+section+'.v1.'+index.game
      panel.open=readSetting(key+'.open',true)!==false
      panel.ontoggle=()=>store(key+'.open',JSON.stringify(panel.open))
    }
    const saved=readSetting(this.recentKey,[])
    this.recent=Array.isArray(saved)?saved.filter(id=>typeof id==='string').slice(0,recentLimit):[]
    const slots=[...index.slots.values()]
    choices($('findSlot'),[['','全部類別'],...slots.map(s=>[s.code,s.label])],'')
    const chips=Object.keys(slotIcons).map(code=>index.slots.get(code)).filter(Boolean).slice(0,12)
    $('findShortcuts').replaceChildren(...chips.map(slot=>slotButton(slot,()=>this.select(slot.target))))
    this.reset()
  }
  allRows(){return [...this.rowMap.keys()]}
  reset(){
    this.target=null;this.lastRarity=''
    this.rowMap.clear();this.custom=[];this.scroll=0
    $('findRows').replaceChildren()
    this.showRows()
    $('findBudget').value=''
    $('findFracture').value=''
    $('findOptions').open=false
    choices($('findRarity'),rarities,'')
    choices($('findCoin'),coinChoices(this.index.game),'')
    choices($('findStatus'),listings(this.index.game),'available')
    choices($('findListed'),ages,'')
    choices($('findCorrupt'),corruptions,'')
    choices($('findIdentified'),identificationStates,'')
    this.select(null)
    if(this.visible)document.querySelector('.entryFields').scrollTop=0
  }
  closeList(){
    $('findChoices').hidden=true
    $('findName').setAttribute('aria-expanded','false')
    $('findName').removeAttribute('aria-activedescendant')
    this.highlight=-1
  }
  key(e){
    if(e.isComposing||e.keyCode===229)return
    if(e.key==='Escape'&&(!$('findChoices').hidden||$('findName').value)){
      e.preventDefault();e.stopPropagation()
      $('findName').value=''
      this.waiting=false;this.closeList();this.changed();return
    }
    if(e.key==='Tab'){this.closeList();return}
    if(!['ArrowDown','ArrowUp','Enter'].includes(e.key)||e.ctrlKey)return
    if(e.key==='Enter'&&!this.waiting&&$('findChoices').hidden)return
    e.preventDefault()
    if($('findChoices').hidden)this.suggest(true)
    if(!this.matches.length)return
    if(e.key==='Enter'){this.select(this.matches[Math.max(this.highlight,0)]);return}
    const options=$('findChoices').querySelectorAll('[role=option]')
    if(!options.length)return
    const down=e.key==='ArrowDown'
    this.highlight=this.highlight<0?(down?0:options.length-1):(this.highlight+(down?1:-1)+options.length)%options.length
    for(const [i,option] of options.entries())option.setAttribute('aria-selected',String(i===this.highlight))
    $('findName').setAttribute('aria-activedescendant',options[this.highlight].id)
    options[this.highlight].scrollIntoView({block:'nearest'})
  }
  suggest(browse=false){
    const input=$('findName'),word=input.value.trim(),code=$('findSlot').value
    const list=$('findChoices')
    this.closeList()
    const wasWaiting=this.waiting
    this.waiting=!!word
    this.matches=word?findTargets(this.index,word,code):browse&&code?
      this.index.targets.filter(t=>t.slot.code===code&&t.kind!=='category'):[]
    if(wasWaiting!==this.waiting)this.changed()
    if(!word&&!this.matches.length)return
    list.hidden=false
    input.setAttribute('aria-expanded','true')
    list.replaceChildren()
    list.scrollTop=0
    let shown=0
    const more=()=>{
      const batch=this.matches.slice(shown,shown+32)
      for(const t of batch){
        const pick=button('',()=>this.select(t),'findPick')
        pick.id='findChoice'+t.id;pick.tabIndex=-1
        pick.setAttribute('role','option');pick.setAttribute('aria-selected','false')
        pick.append(node('span',targetName(t)),node('small',describe(t)+(international&&t.ref?' · '+t.ref:'')))
        if(t.ref){
          pick.firstChild.dataset.english=t.ref
          pick.lastChild.dataset.english=describe(t)
        }
        list.append(pick)
      }
      shown+=batch.length
      if(shown<this.matches.length){
        const b=button('再顯示 '+Math.min(this.matches.length-shown,32)+' 筆',()=>{b.remove();more()},'link findMore')
        list.append(b)
      }
    }
    if(!this.matches.length)list.append(node('p',code?'此類別沒有符合項目。請改選「全部類別」再試。':'找不到裝備，請換關鍵字或直接選擇部位。'))
    else more()
  }
  openBases(){
    this.closeList()
    const slot=$('baseSlot'),search=$('baseSearch'),list=$('baseList')
    const slots=[...this.index.slots.values()].filter(s=>this.index.targets.some(t=>t.slot===s&&t.kind==='base'))
    choices(slot,[['','選擇部位'],...slots.map(s=>[s.code,s.label])],this.target?.slot.code||'')
    const picks=new Map(this.bases.map(t=>[t.base,t]))
    const sync=()=>{
      const n=picks.size
      $('baseCount').textContent='已選 '+n+(native&&!international?' / 12':'')+' 種'
      $('baseClear').disabled=!n
      $('baseApply').disabled=!slot.value
      $('baseApply').textContent=n?'套用 '+n+' 種':'不限底材'
      $('baseHint').textContent=!slot.value?'先選一個部位':n>1?(native&&!international?'依序查詢，合併比價':'每種底材各有交易連結'):'同一部位可勾選多種'
      $('baseTags').replaceChildren(...[...picks.values()].map(t=>removeBase(t,()=>toggle(t))))
      for(const el of list.querySelectorAll('button'))el.setAttribute('aria-pressed',String(picks.has(el.dataset.base)))
    }
    const toggle=t=>{
      if(picks.has(t.base))picks.delete(t.base)
      else if(native&&!international&&picks.size>=12){toast('桌面版最多同時保留 12 組分頁，請分批查詢。');return}
      else picks.set(t.base,t)
      sync()
    }
    const draw=()=>{
      const term=search.value.trim()
      const matches=term?findTargets(this.index,term,slot.value):this.index.targets
      const bases=new Map(matches.filter(t=>t.kind==='base'&&t.slot.code===slot.value).map(t=>[t.base,t]))
      list.replaceChildren(...[...bases.values()].map(t=>{
        const b=button(t.base,()=>toggle(t),'baseChoice')
        b.title=t.ref;b.dataset.base=t.base;b.dataset.english=t.ref
        return b
      }))
      if(!bases.size)list.append(node('p',slot.value?'沒有符合的底材，試試其他關鍵字。':'選擇裝備類別後，會列出可用底材。'))
      list.scrollTop=0;sync()
    }
    slot.onchange=()=>{picks.clear();search.value='';draw()}
    search.value='';search.oninput=draw
    $('baseClear').onclick=()=>{picks.clear();sync()}
    $('baseApply').onclick=()=>{
      const selected=[...picks.values()]
      $('basePicker').close()
      this.select(selected.length===1?selected[0]:this.index.slots.get(slot.value).target,selected)
    }
    draw()
    showDialog('basePicker')
    if(slot.value&&!matchMedia('(pointer:coarse)').matches)search.focus()
  }
  select(t,bases=t?.kind==='base'?[t]:[]){
    this.closeList()
    this.waiting=false
    $('findName').value=''
    const rarity=$('findRarity')
    if(this.target?.name&&!t?.name)rarity.value=this.lastRarity||''
    if(t?.name&&!this.target?.name)this.lastRarity=rarity.value
    if(t?.name)rarity.value='unique'
    rarity.disabled=!!t?.name
    $('findSlot').value=t?.slot.code||''
    $('findBases').open=true
    if(!t){
      $('findBaseSlot').textContent='裝備選擇'
      $('findBaseSummary').textContent=''
    }else{
      $('findBaseSlot').textContent=t.slot.label
      const label=$('findBaseSummary')
      const name=node('span',bases.length>1?bases.length+' 種底材':t.kind==='category'?'所有底材':targetName(t))
      if(t.ref)name.dataset.english=t.ref
      label.replaceChildren(name)
      if(t.name)label.append(' · ',node('span',t.base||'所有底材'))
    }
    $('findStart').hidden=!!t
    $('findSettings').hidden=$('findTradeGroup').hidden=!t
    $('findSelected').hidden=!t||t.kind==='category'
    $('findName').placeholder=t?'指定底材或傳奇':'部位、底材、傳奇'
    this.target=t
    this.bases=bases
    const multiple=bases.length>1
    $('chosenBases').hidden=!multiple
    $('chosenBases').replaceChildren()
    if(multiple){
      $('findName').placeholder='輸入名稱可改為單選'
      $('chosenBases').append(...bases.map(base=>removeBase(base,()=>{
        const rest=bases.filter(b=>b!==base)
        this.select(rest.length===1?rest[0]:t,rest)
      })),button('全部解除',()=>this.select(t.slot.target),'link'))
    }
    this.refreshTiers()
    if(t){
      $('findSelectedTitle').dataset.english=t.ref||''
      $('findSelectedTitle').textContent=targetName(t)
      $('findSelectedBase').textContent=describe(t)
      this.stats=finderStats(this.index,t)
      let removed=0
      for(const stat of [...this.custom]){
        if(!this.stats.byId.has(stat.tradeId[0])){this.removeCustom(stat,false);removed++}
      }
      if(removed)toast('已移除不適用於此部位的 '+removed+' 項裝備數值。')
      this.quick=new Map(quickStats(t.slot.code,this.stats).map(([title,id])=>[id,title]))
      $('findQuickCount').textContent=this.quick.size
      $('findQuick').replaceChildren(...Array.from(this.quick.keys(),id=>this.statButton(this.stats.byId.get(id))))
      this.renderRecent()
    }
    this.changed()
    if(this.visible)document.querySelector('.entryFields').scrollTop=0
  }
  statButton(entry){
    const title=this.quick.get(entry.id)
    const b=button(title||'',()=>{
      const stat=this.allRows().find(s=>sameTradeIds(s.tradeId,entry.ids))
      if(stat&&!stat.disabled){stat.disabled=true;this.changed()}
      else this.add([entry])
    },'chip')
    if(!title){
      const label=node('span',entry.label)
      if(entry.english)label.dataset.english=entry.english+(entry.label.match(/〔.+〕$/)?.[0]||'')
      if(entry.kind!=='property')b.append(node('small',affixKinds[entry.kind]))
      b.append(label)
    }
    b.dataset.stat=entry.id
    b.title=entry.label
    return b
  }
  remember(ids){
    // 只保留條件代碼，重新加入時不帶入上次的數值。
    this.recent=[...new Set([...ids].reverse().concat(this.recent))].slice(0,recentLimit)
    store(this.recentKey,JSON.stringify(this.recent))
    this.renderRecent()
  }
  renderRecent(){
    const entries=new Set(this.recent.map(id=>this.stats.byId.get(id)).filter(Boolean))
    $('findRecent').hidden=!entries.size
    $('findRecentCount').textContent=entries.size
    const host=$('findRecentPicks')
    host.replaceChildren(...Array.from(entries,(entry,i)=>{
      const pair=node('span','','recentPick')
      const pick=this.statButton(entry)
      pick.id='recentStat'+i
      const remove=button('×',()=>{
        // 同一詞可能對應多個代碼。保留目前部位看不到的紀錄及已填的搜尋條件。
        this.recent=this.recent.filter(id=>this.stats.byId.get(id)!==entry)
        const saved=JSON.stringify(this.recent)
        store(this.recentKey,saved)
        if(store(this.recentKey)!==saved)toast('儲存失敗，請確認本機空間。')
        const next=pair.nextElementSibling||pair.previousElementSibling
        pair.remove()
        $('findRecentCount').textContent=host.childElementCount
        $('findRecent').hidden=!host.childElementCount
        ;(next?.querySelector('.recentRemove')||$('findAdd')).focus({preventScroll:true})
      },'recentRemove')
      remove.title='從最近選過移除'
      remove.setAttribute('aria-label',remove.title)
      remove.setAttribute('aria-describedby',pick.id)
      pair.append(pick,remove)
      return pair
    }))
  }
  updateTiers(stat,controls){
    // 「全部類別」只是換部位的中間狀態。確定新目標後才重算，重設仍會清空所有列。
    if(!this.target)return
    super.updateTiers(stat,controls)
    if(this.index.game!==2)return
    if(!controls.bounds&&!controls.manual){
      controls.manual=node('small','無對應 T，請手填','tierManual')
      controls.row.querySelector('.modSub').append(controls.manual)
    }
    if(controls.manual)controls.manual.hidden=!!controls.bounds||stat.disabled
  }
  refreshTiers(){
    const t=this.target
    this.ranges=null
    if(!t||this.index.game!==2||t.name||['unique','normal'].includes($('findRarity').value))return
    const bases=this.bases.length?this.bases.map(b=>b.ref):this.index.targets.filter(x=>x.slot===t.slot&&x.kind==='base').map(x=>x.ref)
    this.ranges=tierRanges(this.equipment(),this.market.db.trade,bases)
  }
  add(entries,{example=false}={}){
    let first
    for(const entry of entries){
      let stat=this.custom.find(s=>sameTradeIds(s.tradeId,entry.ids))
      if(!stat){
        stat=extraRow(entry)
        this.custom.push(stat)
        $('findRows').append(this.makeRow(stat,true))
      }
      stat.disabled=false
      first??=this.rowMap.get(stat)
    }
    if(first)this.showRows()
    if(!example)this.remember(entries.map(entry=>entry.id))
    this.changed()
    if(!example&&first){
      first.row.scrollIntoView({block:'nearest'})
      const ctl=matchMedia('(max-width:810px)').matches?first.ck:first.fields[0]||first.ck
      ctl.focus({preventScroll:true})
    }
  }
  removeCustom(stat,update=true){
    this.rowMap.get(stat).row.remove()
    this.rowMap.delete(stat)
    this.custom=this.custom.filter(s=>s!==stat)
    if(update)this.changed()
  }
  example(code){
    this.reset()
    this.select(this.index.slots.get(code).target)
    const pairs=code==='armour.boots'?[['pseudo.pseudo_increased_movement_speed',30],['property.es',170],['pseudo.pseudo_total_elemental_resistance',45]]:
      [['pseudo.pseudo_total_chaos_resistance',20],['pseudo.pseudo_number_of_empty_prefix_mods',1]]
    this.add(pairs.map(([key])=>this.stats.byId.get(key)),{example:true})
    for(const [index,[,n]] of pairs.entries()){
      const stat=this.custom[index]
      stat.roll.min=n
      this.rowMap.get(stat).fields[0].value=n
    }
    $('findRarity').value='rare'
    this.changed()
  }
  changed(){
    this.sync()
    // 尚未套用的搜尋文字不能沿用舊底材摘要。
    $('findPending').hidden=!this.waiting
    $('findBaseSummary').hidden=this.waiting
    const active=this.allRows().filter(s=>!s.disabled)
    $('findPicked').hidden=!this.custom.length
    $('findConditionsCount').textContent=this.custom.length?String(active.length):''
    $('findCount').textContent='自選條件 · '+this.custom.filter(s=>!s.disabled).length
    const needsCheck=active.some(s=>s.tag==='property'&&!['property.ilvl','property.quality','property.links','property.rune_sockets','property.lvl'].includes(s.tradeId[0]))
    $('findHelp').hidden=!!this.custom.length&&!needsCheck
    $('findHelp').textContent=needsCheck?(native&&!international?'官網數值可能含品質加成，這裡會再核對掛單的實際面板。':'官網數值可能含品質加成，請打開掛單核對裝備目前的數值。'):'點選常用條件，再填下限或上限。沒有指定詞綴也能搜尋。'
    for(const b of $('findSettings').querySelectorAll('#findQuick [data-stat],#findRecentPicks [data-stat]')){
      b.setAttribute('aria-pressed',String(active.some(s=>s.tradeId.includes(b.dataset.stat))))
    }
    $('findSummary').textContent=['findStatus','findListed','findCorrupt'].map(current).join(' · ')
    const budget=$('findBudget').value
    const coin=$('findCoin').value?current('findCoin'):''
    const brief=[
      $('findRarity').value&&current('findRarity'),
      budget?'≤ '+budget+' '+(coin||'（請選通貨）'):coin,
      $('findStatus').value!=='available'&&current('findStatus'),
      $('findListed').value&&current('findListed'),
      $('findCorrupt').value&&current('findCorrupt'),
      $('findIdentified').value&&current('findIdentified'),
      $('findFracture').value&&current('findFracture')
    ].filter(Boolean)
    $('findTradeBrief').replaceChildren(...brief.map(value=>node('span',value)))
    if(this.visible)this.notify()
  }
  get summary(){
    const rows=Array.from($('findRows').querySelectorAll('.mod.selected'),conditionText)
    if($('findRarity').value&&!this.target?.name)rows.unshift(current('findRarity'))
    if($('findListed').value)rows.push('上架 '+current('findListed'))
    if($('findCorrupt').value)rows.push(current('findCorrupt'))
    if($('findIdentified').value)rows.push(current('findIdentified'))
    if($('findFracture').value)rows.push(current('findFracture'))
    return rows
  }
  get sheet(){
    if(!this.target||this.waiting)return null
    const t=this.target
    const price=$('findBudget').value,coin=current('findCoin')
    const multi=this.bases.length>1
    const info=[multi?this.bases.map(b=>b.base).join('、'):t.name?describe(t):t.kind==='base'?'指定底材':t.slot.label+' · 所有底材',current('findStatus'),
      price?'最高 '+price+' '+($('findCoin').value?coin:'（請選通貨）'):coin].join('　·　')
    return {game:this.index.game,finder:true,category:t.slot.label,item:{category:t.slot.type},name:multi?t.slot.label+' · '+this.bases.length+' 種底材':targetName(t),multi,
      base:t.base,ref:t.ref,unique:!!t.name,unid:$('findIdentified').value==='false',simple:true,mods:[],summary:this.summary,info}
  }
  searchOptions(){
    return {currency:$('findCoin').value,budget:$('findBudget').value,
      rarity:$('findRarity').value,listed:$('findListed').value,status:$('findStatus').value,
      corrupted:$('findCorrupt').value,identified:$('findIdentified').value,fracture:$('findFracture').value,rows:this.custom}
  }
  query(league){
    if(this.waiting)throw Error('請從清單挑選一項符合的裝備。')
    for(const input of $('finder').querySelectorAll('input:enabled')){
      if(input.closest('[hidden]'))continue
      if(!input.checkValidity()){
        this.showRows()
        for(let d=input.closest('details');d;d=d.parentElement.closest('details'))d.open=true
        input.reportValidity()
        throw Error(input.id==='findBudget'?'請填正數預算，或留白不限。':'請檢查指定條件的數值。')
      }
    }
    const build=t=>inMarket(findQuery(this.index,league,t,this.searchOptions()),this.market.global,t.ref)
    try{
      if(this.bases.length<2)return build(this.target)
      const parts=this.bases.map(build)
      return {...parts[0],parts}
    }catch(error){
      // 驗證失敗時展開需要修正的欄位，不改寫條件。
      if($('findBudget').value)$('findTradeGroup').open=true
      else this.showRows()
      throw error
    }
  }
}
