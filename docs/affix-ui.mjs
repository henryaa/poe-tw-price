import {affixIndex,affixKinds,findAffixes,sameTradeIds} from './affixes.mjs'
import {$,button,choices,node,showDialog} from './ui.mjs'

const batch=40
const shortcuts=['生命','混抗','跑速','護盾','空前綴','空後綴']
const seasonKeys=['賽季','地圖詞綴','碑牌詞綴']
export class AffixPicker {
  constructor(apply){
    this.apply=apply
    const search=$('affixSearch'),kind=$('affixKind')
    search.oninput=e=>{if(!e.isComposing)this.search()}
    search.oncompositionend=()=>this.search()
    search.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return
      if(e.key==='Escape'){e.preventDefault();$('affixPicker').close();return}
      if(e.key!=='Enter')return
      e.preventDefault()
      if(!this.found.length)return
      const first=this.found[0]
      if(!this.enabled.has(first.id))this.toggle(first)
    }
    kind.onchange=()=>this.search()
    $('affixApply').onclick=()=>{
      if(!this.picks.size)return
      $('affixPicker').close()
      this.commit([...this.picks.values()])
    }
  }
  open(trade,game,rows,{index,commit,canTier}={}){
    this.canTier=canTier
    this.index=index||affixIndex(trade)
    this.commit=commit||this.apply
    this.picks=new Map()
    this.enabled=new Set()
    this.existing=new Set()
    for(const stat of rows){
      const entry=this.index.byId.get(stat.tradeId?.[0])
      if(!entry||!sameTradeIds(entry.ids,stat.tradeId))continue
      this.existing.add(entry.id)
      if(!stat.disabled)this.enabled.add(entry.id)
    }
    $('affixGame').textContent='PoE '+game
    this.shortcuts=game===2?[...shortcuts,...seasonKeys]:shortcuts
    $('affixQuick').replaceChildren(...this.shortcuts.map(key=>button(key,()=>{
      $('affixKind').value='';$('affixSearch').value=key;this.search()
    },'chip')))
    $('affixSearch').value=''
    choices($('affixKind'),[['','全部類型'],...this.index.kinds.map(k=>[k,affixKinds[k]])],'')
    this.search()
    showDialog('affixPicker')
  }
  search(){
    const input=$('affixSearch').value.trim(),type=$('affixKind').value
    this.found=findAffixes(this.index,input,type)
    this.shown=0
    const title=input||type?'符合條件':'常用優先'
    $('affixStatus').textContent=this.found.length?title+' · '+this.found.length.toLocaleString('zh-TW')+' 條':'沒有符合的詞綴，請縮短關鍵字或切換類型。'
    for(const [i,b] of [...$('affixQuick').children].entries())b.setAttribute('aria-pressed',String(this.shortcuts[i]===input&&!type))
    const list=$('affixList')
    list.replaceChildren()
    this.more()
    list.scrollTop=0
  }
  more(){
    const list=$('affixList')
    $('affixMore')?.remove()
    for(const entry of this.found.slice(this.shown,this.shown+batch)){
      const {id,kind,label}=entry
      const b=button('',()=>this.toggle(entry),'affixChoice')
      b.dataset.stat=id
      b.disabled=this.enabled.has(id)
      if(entry.english)b.title=entry.english
      const bilingual=entry.english&&/[a-z]/i.test($('affixSearch').value)
      b.append(node('small',affixKinds[kind]),node('span',bilingual?label+' · '+entry.english:label),node('strong'))
      if(entry.english)b.children[1].dataset.english=entry.english+(entry.label.match(/〔.+〕$/)?.[0]||'')
      if(this.canTier?.(entry))b.firstChild.append(node('span','可選 T','tierAvailable'))
      list.append(b)
      this.shown++
    }
    if(this.shown<this.found.length){
      const more=button('再顯示 '+Math.min(batch,this.found.length-this.shown)+' 條',()=>this.more(),'link')
      more.id='affixMore'
      list.append(more)
    }
    this.sync()
  }
  toggle(entry){
    if(this.picks.has(entry.id))this.picks.delete(entry.id)
    else this.picks.set(entry.id,entry)
    this.sync()
  }
  sync(){
    for(const b of $('affixList').querySelectorAll('.affixChoice')){
      const id=b.dataset.stat,checked=this.picks.has(id)
      b.setAttribute('aria-pressed',String(checked||b.disabled))
      b.lastElementChild.textContent=b.disabled?'已啟用':checked?'✓':this.existing.has(id)?'啟用':'＋'
    }
    const picks=$('affixPicks')
    picks.replaceChildren()
    for(const entry of this.picks.values()){
      const caption=affixKinds[entry.kind]+' · '+entry.label
      const x=button(caption+' ×',()=>this.toggle(entry),'chip')
      x.setAttribute('aria-label','取消選取'+caption)
      picks.append(x)
    }
    const n=this.picks.size
    $('affixApply').disabled=!n
    $('affixApply').textContent=n?'加入 '+n+' 條':'加入條件'
  }
}
