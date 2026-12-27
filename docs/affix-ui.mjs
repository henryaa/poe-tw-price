import {affixIndex,affixKinds,findAffixes,sameTradeIds,scopedAffixes,extraRow} from './affixes.mjs'
import {$,button,choices,node,showDialog} from './ui.mjs'

const twKinds={...affixKinds,explicit:'顯性',implicit:'隱性',pseudo:'偽屬性'}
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
      if(this.index.atlas&&first.ambiguous&&this.found.length>1){
        $('affixStatus').textContent='同名詞綴有不同代碼，請展開詳情核對後點選。'
        return
      }
      if(!first.note?.review&&!this.enabled.has(first.id))this.toggle(first)
    }
    $('affixTopic').onchange=$('affixSide').onchange=kind.onchange=()=>this.search()
    $('affixApply').onclick=()=>{
      if(!this.picks.size)return
      $('affixPicker').close()
      this.commit([...this.picks.values()])
    }
  }
  open(trade,game,rows,{index,commit,canTier,ranges,target}={}){
    this.canTier=canTier
    this.index=index||affixIndex(trade)
    this.ranges=ranges
    this.target=target||'未指定底材'
    const {atlas}=this.index
    this.kinds=atlas?twKinds:affixKinds
    $('affixScope').hidden=!atlas
    $('affixSearch').placeholder=atlas?'詞綴、英文或交易 ID':'搜尋詞綴，如混抗、跑速'
    choices($('affixTopic'),[['','全部主題'],...(atlas?.topics||[]).map(t=>[t,t]),['未知','未分類']],'')
    choices($('affixSide'),[['','不限前後綴'],['前綴','前綴（推定）'],['後綴','後綴（推定）'],['未知','無階級對照']],'')
    $('affixSide').disabled=!ranges
    $('affixSide').title=ranges?'依目前底材的 PoB 2 詞綴池推定':'此目標缺少可核對的階級池'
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
      $('affixTopic').value=$('affixSide').value=$('affixKind').value='';$('affixSearch').value=key;this.search()
    },'chip')))
    $('affixSearch').value=''
    choices($('affixKind'),[['','全部類型'],...this.index.kinds.map(k=>[k,this.kinds[k]])],'')
    this.search()
    showDialog('affixPicker')
  }
  inspect(input){
    $('affixSearch').value=input
    this.search()
    if(this.found.length===1){
      const details=$('affixList').querySelector('details')
      if(details)details.open=true
    }
  }
  search(){
    const input=$('affixSearch').value.trim(),type=$('affixKind').value
    const topic=$('affixTopic').value,side=$('affixSide').value
    this.found=scopedAffixes(findAffixes(this.index,input,type),topic,side,this.ranges)
    this.shown=0
    const title=input||type||side||topic?'符合條件':'常用優先'
    $('affixStatus').textContent=this.found.length?title+' · '+this.found.length.toLocaleString('zh-TW')+' 條':'沒有符合的詞綴，請縮短關鍵字或切換類型。'
    for(const [i,b] of [...$('affixQuick').children].entries())b.setAttribute('aria-pressed',String(this.shortcuts[i]===input&&!type&&!topic&&!side))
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
      b.disabled=!!entry.note?.review||this.enabled.has(id)
      if(entry.english)b.title=entry.english
      const bilingual=entry.english&&entry.english!==label&&/[a-z]/i.test($('affixSearch').value)
      b.append(node('small',this.kinds[kind]),node('span',bilingual?label+' · '+entry.english:label),node('strong'))
      if(entry.english)b.children[1].dataset.english=entry.english+(entry.label.match(/〔.+〕$/)?.[0]||'')
      if(this.canTier?.(entry)||this.index.atlas&&this.ranges?.(extraRow(entry)))b.firstChild.append(node('span','可選 T','tierAvailable'))
      if(entry.topics){
        const wrap=node('div','','atlasRow')
        const details=node('details'),summary=node('summary','詳情')
        summary.setAttribute('aria-label',label+'的詞綴詳情')
        details.append(summary)
        const meta=node('div','','atlasInfo')
        if(entry.note?.hint)b.children[1].prepend(node('div','星衡暫譯 · '+entry.note.hint))
        const tags=entry.topics.join(' · ')||'未分類'
        const pill=node('div',tags,'atlasTopics')
        b.children[1].append(pill)
        const expand=()=>{
          if(!details.open||meta.childElementCount)return
          const {atlas}=this.index
          const source='台服交易詞庫 · PoE 2 '+atlas.version+' · '+atlas.date
          meta.append(node('div',source),node('div',this.target+'（查價目標）'),
            node('div',entry.english||(entry.note?.reference?'顯性英文參考 · '+entry.note.reference:'英文對照未知')),node('code',entry.ids.join(' 或 ')))
          if(entry.noChinese)meta.append(node('div','台服僅提供英文，繁中提示供搜尋。'))
          if(entry.note?.review)meta.append(node('div','原始資料含 DNT 標記或缺少內容，僅供查閱。'))
          if(entry.ids.length>1)meta.append(node('div','已知等價群組，符合任一代碼即可。'))
          if(entry.ambiguous)meta.append(node('div','同名代碼分開查詢，請核對版本與來源。'))
          const tiers=this.ranges?.(extraRow(entry))
          if(tiers){
            meta.append(node('div','PoB 2 v0.26.0 推定'+(kind==='pseudo'?' · 單條參考，合計無階級':'')+(tiers[0].average?' · 平均傷害':'')))
            const grid=node('div','','atlasTiers')
            for(const t of tiers)grid.append(node('span',t.kind+' '+t.tier+' '+t.min+'–'+t.max))
            meta.append(grid)
          }else meta.append(node('div','前後綴與階級未知，請核對物品進階說明。'))
        }
        details.ontoggle=expand
        details.append(meta)
        wrap.append(b,details)
        list.append(wrap)
      }else list.append(b)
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
      if(this.index.byId.get(id)?.note?.review){b.lastElementChild.textContent='僅查閱';continue}
      b.setAttribute('aria-pressed',String(checked||b.disabled))
      b.lastElementChild.textContent=b.disabled?'已啟用':checked?'✓':this.existing.has(id)?'啟用':'＋'
    }
    const picks=$('affixPicks')
    picks.replaceChildren()
    for(const entry of this.picks.values()){
      const caption=this.kinds[entry.kind]+' · '+entry.label
      const x=button(caption+' ×',()=>this.toggle(entry),'chip')
      x.setAttribute('aria-label','取消選取'+caption)
      picks.append(x)
    }
    const n=this.picks.size
    $('affixApply').disabled=!n
    $('affixApply').textContent=n?'加入 '+n+' 條':'加入條件'
  }
}
