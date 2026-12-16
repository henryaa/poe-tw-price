import {$,button,choices,conditionText,native,node,toast} from './ui.mjs'
import {StatRows} from './filters.mjs'
import {extraRow,sameTradeIds} from './affixes.mjs'
import {ages} from './analysis.mjs'
import {coinChoices,corruptions,finderIndex,finderStats,findQuery,findTargets,listings,quickStats,rarities,targetName} from './finder.mjs'

const common=['armour.boots','accessory.ring','accessory.amulet','armour.gloves','armour.helmet','armour.chest','accessory.belt','armour.shield','weapon.bow','weapon.crossbow','weapon.wand','weapon.spear','weapon.sceptre','weapon.twosword']
const current=id=>$(id).selectedOptions[0]?.textContent
const describe=t=>t.kind==='category'?'所有底材':t.kind==='unique'?'傳奇 · '+(t.base||'所有底材'):'底材 · '+t.slot.label
let dataPromise
export function finderData(){
  return dataPromise??=fetch(new URL('./data/finder.json',import.meta.url)).then(r=>{
    if(!r.ok)throw Error()
    return r.json()
  }).catch(()=>{dataPromise=null;throw Error('裝備清單暫時無法載入，請重試。')})
}

export class Finder extends StatRows {
  constructor(picker,notify){
    super()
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
    $('clearFinder').onclick=()=>this.reset()
    $('findAdd').onclick=()=>this.picker.open(null,this.index.game,this.rowMap.keys(),{
      index:this.stats,commit:entries=>this.add(entries)
    })
    $('findBudget').oninput=()=>this.changed()
    for(const id of ['findStatus','findCoin','findListed','findRarity','findCorrupt'])$(id).onchange=()=>this.changed()
    $('findOptions').ontoggle=()=>$('findOptions').querySelector('summary span:last-child').textContent=$('findOptions').open?'收合':'調整'
  }
  async prepare(market){
    if(market===this.market)return
    const index=finderIndex(market.game,await finderData(),market.db.trade)
    this.market=market
    this.index=index
    const slots=[...index.slots.values()]
    choices($('findSlot'),[['','全部類別'],...slots.map(s=>[s.code,s.label])],'')
    const chips=common.map(code=>index.slots.get(code)).filter(Boolean).slice(0,12)
    $('findShortcuts').replaceChildren(...chips.map(slot=>button(slot.label,()=>this.select(slot.target),'chip')))
    this.reset()
  }
  reset(){
    this.target=null;this.lastRarity=''
    this.rowMap.clear();this.custom=[];this.scroll=0
    $('findRows').replaceChildren()
    $('findBudget').value=''
    $('findOptions').open=false
    choices($('findRarity'),rarities,'')
    choices($('findCoin'),coinChoices(this.index.game),'')
    choices($('findStatus'),listings(this.index.game),'available')
    choices($('findListed'),ages,'')
    choices($('findCorrupt'),corruptions,'')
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
        pick.append(node('span',targetName(t)),node('small',describe(t)))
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
  select(t){
    this.closeList()
    this.waiting=false
    $('findName').value=''
    const rarity=$('findRarity')
    if(this.target?.name&&!t?.name)rarity.value=this.lastRarity||''
    if(t?.name&&!this.target?.name)this.lastRarity=rarity.value
    if(t?.name)rarity.value='unique'
    rarity.disabled=!!t?.name
    $('findSlot').value=t?.slot.code||''
    $('findStart').hidden=!!t
    $('findSettings').hidden=!t
    $('findSelected').hidden=!t||t.kind==='category'
    $('findName').placeholder=t?'指定底材或傳奇':'部位、底材、傳奇'
    this.target=t
    if(t){
      $('findSelectedTitle').textContent=targetName(t)
      $('findSelectedBase').textContent=describe(t)
      this.stats=finderStats(this.index,t)
      let removed=0
      for(const stat of [...this.custom]){
        if(!this.stats.byId.has(stat.tradeId[0])){this.removeCustom(stat,false);removed++}
      }
      if(removed)toast('已移除不適用於此部位的 '+removed+' 項裝備數值。')
      const quick=quickStats(t.slot.code,this.stats)
      $('findQuick').replaceChildren(...quick.map(([title,id])=>{
        const b=button(title,()=>{
          const stat=this.custom.find(s=>s.tradeId.includes(id))
          if(stat&&!stat.disabled){stat.disabled=true;this.changed()}
          else this.add([this.stats.byId.get(id)])
        },'chip')
        b.dataset.stat=id
        b.title=this.stats.byId.get(id).label
        return b
      }))
    }
    this.changed()
    if(this.visible)document.querySelector('.entryFields').scrollTop=0
  }
  add(entries,focus=true){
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
    this.changed()
    if(focus&&first){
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
    this.add(pairs.map(([key])=>this.stats.byId.get(key)),false)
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
    const active=this.custom.filter(s=>!s.disabled)
    $('findRowsHead').hidden=!this.custom.length
    $('findCount').textContent='已選 '+active.length+' 條'
    const needsCheck=active.some(s=>s.tag==='property'&&!['property.ilvl','property.quality','property.links','property.rune_sockets','property.lvl'].includes(s.tradeId[0]))
    $('findHelp').hidden=!!this.custom.length&&!needsCheck
    $('findHelp').textContent=needsCheck?(native?'官網數值可能含品質加成，這裡會再核對掛單的實際面板。':'官網數值可能含品質加成，請打開掛單核對裝備目前的數值。'):'點選常用條件，再填下限或上限。沒有指定詞綴也能搜尋。'
    for(const b of $('findQuick').children)b.setAttribute('aria-pressed',String(active.some(s=>s.tradeId.includes(b.dataset.stat))))
    $('findSummary').textContent=['findStatus','findListed','findCorrupt'].map(current).join(' · ')
    if(this.visible)this.notify()
  }
  get summary(){
    const rows=Array.from($('findRows').querySelectorAll('.mod.selected'),conditionText)
    if($('findRarity').value&&!this.target?.name)rows.unshift(current('findRarity'))
    if($('findListed').value)rows.push('上架 '+current('findListed'))
    if($('findCorrupt').value)rows.push(current('findCorrupt'))
    return rows
  }
  get sheet(){
    if(!this.target||this.waiting)return null
    const t=this.target
    const price=$('findBudget').value,coin=current('findCoin')
    const info=[t.name?describe(t):t.kind==='base'?'指定底材':t.slot.label+' · 所有底材',current('findStatus'),
      price?'最高 '+price+' '+($('findCoin').value?coin:'（請選通貨）'):coin].join('　·　')
    return {game:this.index.game,finder:true,category:t.slot.label,item:{category:t.slot.type},name:targetName(t),
      base:t.base,unique:!!t.name,simple:true,mods:[],summary:this.summary,info}
  }
  query(league){
    if(this.waiting)throw Error('請從清單挑選一項符合的裝備。')
    for(const input of $('finder').querySelectorAll('input:enabled')){
      if(!input.checkValidity()){
        input.reportValidity()
        throw Error(input.id==='findBudget'?'請填正數預算，或留白不限。':'請檢查指定條件的數值。')
      }
    }
    return findQuery(this.index,league,this.target,{currency:$('findCoin').value,budget:$('findBudget').value,
      rarity:$('findRarity').value,listed:$('findListed').value,status:$('findStatus').value,
      corrupted:$('findCorrupt').value,rows:this.custom})
  }
}
