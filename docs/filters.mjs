import {precisionPanel} from './precision-ui.mjs'
import {international} from './realm.mjs'
import {ages,allRows,canPickRarity,describeStat,markStat,mechanismNames,plan,presetLabels} from './analysis.mjs'
import {affixIndex,affixKinds,extraRow,sameTradeIds,equivalentKinds} from './affixes.mjs'
import {AffixPicker} from './affix-ui.mjs'
import {filterGrade,tierRanges} from './tiers.mjs'
import {gradeTag} from './ui.mjs'
import {money} from './core.mjs'
import {$,button,choices,drop,error,labeled,node,native,store} from './ui.mjs'

const numericLabels={itemLevel:'物品等級',quality:'品質 %',gemLevel:'寶石等級',augmentSockets:'符文插槽',socketNumber:'插槽數',linkedSockets:'連線數',areaLevel:'區域等級',mapTier:'地圖階級',whiteSockets:'白色插槽'}
const tags={implicit:'固定',enchant:'附魔',corrupted:'汙染',rune:'增幅',fractured:'破裂',crafted:'工藝',desecrated:'褻瀆',variant:'變體','mercenary-primary':'主要技能','mercenary-support':'輔助技能','mercenary-utility':'其他技能'}
const presetName=(p,i)=>presetLabels[p.id]||(/^[IVX]+$/.test(p.id)?'區域 '+p.id:'條件組 '+(i+1))
const keys=['status','currency','listed']
const groups=[['property','裝備數值'],['pseudo','合計屬性'],['direct','物品詞綴'],['raw','原始詞綴']]
const rowGroup=s=>s.tag==='property'?'property':s.tag==='pseudo'?'pseudo':s.revealed||s.fromAggregate?'raw':'direct'
const pickKey=(kind,game,bulk)=>'filter.'+game+'.'+(bulk?'bulk':'trade')+'.'+kind

// 貼上物品與直接搜尋共用勾選、詞綴選項及數值上下限。
export class StatRows {
  // 切換預設或詞綴機制後，原始詞綴可能與手選條件使用同一個交易 ID。
  enforceUnique(active){
    if(active.disabled)return
    for(const other of this.rowMap.keys()){
      if(active!==other&&(active.custom||other.custom)&&sameTradeIds(other.tradeId,active.tradeId))other.disabled=true
    }
  }
  // 選擇狀態只屬於畫面，送到交易站與追價卡的仍是數值上下限。
  tierPicks=new WeakMap()
  updateTiers(stat,controls){
    const list=this.ranges?.(stat)
    if(controls.list===list)return
    const {row,fields,title}=controls
    controls.list=list
    controls.bounds?.remove()
    controls.bounds=null
    controls.resetTier={}
    const picks=this.tierPicks.get(stat)||{}
    this.tierPicks.set(stat,picks)
    const dual=list?.some(t=>t.kind!==list[0].kind)
    const total=stat.tradeId[0].startsWith('pseudo.')
    const average=list?.[0].average
    const group=node('div','','tierBounds')
    for(const [index,key,edge] of [[0,'min','下限'],[1,'max','上限']]){
      const input=fields[index]
      const put=value=>{
        stat.roll[key]=value
        input.value=value??''
      }
      // 換底材時依原先選的 T 級重算，只清除失去對照的自動值。
      if(picks[key]){
        const next=list?.find(t=>t.code===picks[key])
        put(next?.[key])
        if(!next)delete picks[key]
      }
      if(!list)continue
      const wrap=node('div','','tierBound'),caption=node('span')
      const label=title+edge+'階級'+(total?'（單條詞綴參考）':average?'（平均傷害）':'')
      const options=list.map(t=>[t.code,t.kind+' '+t.tier+'　'+(t.min===t.max?t.min:t.min+'–'+t.max)+'　'+edge+' '+t[key]])
      const select=drop('',[['','不限'+edge],...options],picks[key]||'')
      select.setAttribute('aria-label',label)
      select.dataset.edge=key
      caption.setAttribute('aria-hidden','true')
      const paint=()=>{
        const t=list.find(v=>v.code===select.value)
        caption.textContent=t?(dual?t.kind[0]:'')+t.tier:'選 T'
        wrap.classList.toggle('chosen',!!t)
        select.title=label+' · '+(t?select.selectedOptions[0].textContent:'選取後填入'+edge)
      }
      select.onchange=()=>{
        const t=list.find(v=>v.code===select.value)
        if(t)picks[key]=t.code
        else delete picks[key]
        put(t?.[key]);paint();this.changed()
      }
      controls.resetTier[key]=()=>{
        delete picks[key]
        select.value='';paint()
      }
      paint()
      wrap.append(caption,select)
      group.append(wrap)
    }
    if(list){
      if(total||average)group.prepend(node('small',average?'平均傷害':'單條參考','tierNote'))
      if(average)group.title='依平均傷害查詢，不同 T 級的數值可能重疊。'
      controls.bounds=group
      row.append(group)
    }
  }
  makeRow(stat,simple=false){
    const sheet=this.sheet
    const row=node('div','','mod')
    const box=node('div','','modInfo')
    const label=node('label'),ck=node('input'),title=simple?stat.text:describeStat(stat)
    ck.type='checkbox';ck.value=stat.tradeId?.[0]||''
    ck.onchange=()=>{stat.disabled=!ck.checked;this.enforceUnique(stat);this.sync();this.changed()}
    label.append(ck,node('span',title));box.append(label)
    if(stat.english)label.lastChild.dataset.english=stat.english
    const sub=node('div','','modSub'),tier=simple?'':filterGrade(stat,sheet,this.grades)
    if(tier){
      const badge=gradeTag(tier)
      if(this.trade?.atlas&&/T\d/.test(tier)&&!tier.includes('推定'))badge.textContent='原始 '+tier
      sub.append(badge)
    }
    const options=simple?[]:sheet.mod.mechanismOptions(stat,sheet.item)
    let mech
    if(options.length>1){
      mech=drop('',options.map(k=>[k,mechanismNames[k]]),sheet.mod.mechanismMode(stat),value=>{
        try{markStat(sheet,stat,value);this.enforceUnique(stat);this.sync();this.changed()}catch(e){error(e.message)}
      })
      mech.setAttribute('aria-label',title+'的詞綴機制')
      sub.append(mech)
    }else if(stat.custom){
      row.classList.add('customMod')
      row.dataset.stat=stat.tradeId[0]
      const index=this.stats||this.trade?.atlas&&affixIndex(this.trade)
      const variants=equivalentKinds(index,stat.tradeId[0])
      if(variants.length>1){
        const mechanism=drop('',variants.map(r=>[r.id,affixKinds[r.kind]]),stat.tradeId[0],value=>{
          const next=variants.find(r=>r.id===value)
          if(!next||[...this.rowMap.keys()].some(r=>r!==stat&&r.tradeId?.includes(value))){
            mechanism.value=stat.tradeId[0]
            error('已有相同機制的詞綴，請直接使用原有條件。')
            return
          }
          stat.tradeId=[next.id];stat.tag=next.kind
          row.dataset.stat=next.id
          row.querySelector('.affixRemove').setAttribute('aria-label','移除'+affixKinds[stat.tag]+title)
          this.sync();this.changed()
        })
        mechanism.setAttribute('aria-label',title+'的自選詞綴機制')
        sub.append(mechanism)
      }else sub.append(node('small',affixKinds[stat.tag],'affixType'))
    }else if(tags[stat.tag])sub.append(node('small',tags[stat.tag]))
    const atlas=this.trade?.atlas||this.stats?.atlas
    if(atlas&&stat.tradeId?.some(id=>Object.hasOwn(atlas.entries,id))){
      const lookup=button('詞庫',()=>{
        const id=stat.tradeId.find(k=>Object.hasOwn(atlas.entries,k))
        if(!id)return
        $(this.stats?'findAdd':'addAffix').click()
        this.picker.inspect(id)
      },'link atlasLookup')
      lookup.setAttribute('aria-label','查閱詞庫 '+title)
      sub.append(lookup)
    }
    if(sub.childElementCount)box.append(sub)
    row.append(box)
    const fields=[]
    if(stat.roll)for(const [key,edge] of [['min','下限'],['max','上限']]){
      const num=node('input')
      num.type='number';num.step='any';num.placeholder=edge;num.value=stat.roll[key]??''
      num.setAttribute('aria-label',title+edge)
      num.oninput=()=>{
        this.rowMap.get(stat).resetTier?.[key]?.()
        stat.roll[key]=num.value===''?undefined:Number(num.value)
        this.changed()
      }
      fields.push(num);row.append(num)
    }
    if(stat.options){
      const field=drop('',stat.options.map(([v,name])=>[String(v),name]),String(stat.option),v=>{
        stat.option=Number(v);this.changed()
      })
      field.setAttribute('aria-label',title+'的選項')
      field.className='affixOption'
      row.append(field);fields.push(field)
    }else if(!stat.roll)row.classList.add('noRoll')
    if(stat.custom){
      const remove=button('×',()=>this.removeCustom(stat),'link affixRemove')
      remove.setAttribute('aria-label','移除'+affixKinds[stat.tag]+title)
      remove.title='移除這條自選詞綴'
      row.append(remove)
    }
    this.rowMap.set(stat,{ck,mech,row,fields,title,list:this.tierPicks.has(stat)?null:undefined})
    return row
  }
  sync(){
    let n=0
    for(const [stat,controls] of this.rowMap){
      const {ck,mech,row,fields}=controls
      if(stat.roll)this.updateTiers(stat,controls)
      if(controls.bounds)for(const el of controls.bounds.querySelectorAll('select'))el.disabled=stat.disabled
      ck.checked=!stat.disabled;ck.value=stat.tradeId?.[0]||''
      if(ck.checked)n++
      row.classList.toggle('selected',ck.checked)
      if(mech)mech.value=this.sheet.mod.mechanismMode(stat)
      for(const field of fields)field.disabled=stat.disabled
    }
    if(this.count)this.count.textContent='已選 '+n+' 條條件'
    if(this.customBox)this.customBox.querySelector('summary span').textContent='自選詞綴 · '+this.custom.length
  }
}

export class FilterPanel extends StatRows {
  constructor({changed,reparse}){
    super()
    this.changed=(keepCounts=false)=>{
      if(!keepCounts&&this.sheet?.waystone)for(const n of document.querySelectorAll('#precisionBox .stoneCount'))n.textContent='—'
      this.describe();changed()
    }
    this.reparse=reparse
    this.custom=[]
    this.picker=new AffixPicker(entries=>this.addEntries(entries))
    $('addAffix').onclick=()=>this.picker.open(this.trade,this.game,this.rowMap.keys(),{
      ranges:this.ranges,target:this.affixTarget
    })
    for(const k of keys)$(k).onchange=()=>{
      store(pickKey(k,this.game,this.sheet?.bulk),$(k).value)
      this.changed()
    }
    $('priceRarity').onchange=()=>this.changed()
    $('reset').onclick=()=>{
      for(const k of keys)store(pickKey(k,this.game,this.sheet?.bulk),null)
      reparse({candidate:this.sheet?.candidate,reset:true})
    }
  }

  mount(sheet,game,grades,trade,keepAffixes,equipment){
    this.ranges=game===2&&sheet&&!sheet.unique&&!sheet.bulk?tierRanges(equipment,trade,[sheet.base]):null
    this.affixTarget=[sheet?.category||sheet?.kind,sheet?.base].filter(Boolean).join(' · ')
    if($('affixPicker').open)$('affixPicker').close()
    if(!keepAffixes||this.game!==game||!sheet||sheet.bulk)this.custom=[]
    const rarity=$('priceRarity')
    rarity.hidden=!canPickRarity(sheet)
    if(!keepAffixes||rarity.hidden||this.game!==game)rarity.value=''
    if(!keepAffixes||this.game!==game||!sheet||sheet.bulk||sheet.gem)this.fracture=''
    this.trade=trade
    $('addAffix').hidden=!sheet||!!sheet.bulk||!trade
    this.grades=grades
    this.sheet=sheet
    this.game=game
    this.edits={}
    this.added=[]
    this.rowMap=new Map()
    const bulk=sheet?.bulk
    const auto=sheet?.preset?.filters?.trade?.listingType==='securable'?'僅限即時':'即時或在線'
    const statuses=bulk?[['online','在線'],['any','含離線']]:[['','預設 · '+auto],['available','即時或在線'],['securable',game===1?'僅限商人':'僅限即時'],['online','在線'],['any','含離線']]
    const coins=(game===2?['exalted','divine','chaos']:['chaos','divine','exalted']).filter(c=>c!==sheet?.tag).map(c=>[c,money[c]])
    if(bulk&&(game===2||!['divine','chaos'].includes(sheet.tag)))coins.push(['multi','多幣比價'])
    if(!bulk){
      coins.unshift(['',sheet?.preset?.filters?.trade?.currency==='chaos_divine'?'預設 · 混沌／神聖':'預設計價'],['all','所有通貨'])
      if(native&&!international)coins.push(['divine_chaos','神聖＋混沌'],['divine_exalted','神聖＋崇高'],['exalted_chaos','崇高＋混沌'])
    }
    for(const [key,list] of [['status',statuses],['currency',coins],['listed',ages]]){
      choices($(key),list,store(pickKey(key,game,bulk)))
    }
    $('listed').parentElement.hidden=!!bulk
    $('filtersLine').classList.toggle('two',!!bulk)
    $('payLabel').firstElementChild.textContent=bulk?'支付通貨':'計價通貨'
    for(const k of ['choice','extra','mods'])$(k).replaceChildren()
    $('precisionBox')?.remove()
    $('advanced').hidden=true
    if(!sheet||bulk){this.describe();return}
    const f=sheet.preset?.filters
    const box=$('choice')
    if(sheet.variants?.length){
      const list=sheet.variants.map(v=>[v.refName,v.name])
      box.append(labeled('未鑑定候選',drop('candidate',[['','全部 · '+sheet.base],...list],sheet.candidate,candidate=>this.reparse({candidate}))))
    }
    if(sheet.presets?.length>1){
      const list=sheet.presets.map((p,i)=>[p.id,presetName(p,i)])
      box.append(labeled('比對方式',drop('preset',list,sheet.preset.id,presetId=>this.reparse({presetId,candidate:sheet.candidate,tolerance:sheet.tolerance}))))
    }
    if(f?.searchRelaxed?.category&&!sheet.unid){
      const sel=drop('scope',[['wide','同類 · '+sheet.category],['exact','底材 · '+sheet.base]],f.searchRelaxed.disabled?'exact':'wide',value=>{
        f.searchRelaxed.disabled=value==='exact'
        this.changed()
      })
      box.append(labeled('搜尋範圍',sel))
    }
    if(sheet.rare&&!sheet.unid&&!sheet.simple&&sheet.preset.stats.length){
      const opts=[0,5,10,15,20,25,30,40,50].map(n=>[String(n),n+'%'])
      box.append(labeled('數值容差',drop('tolerance',opts,String(sheet.tolerance),value=>this.retune(Number(value)))))
    }
    if(!sheet.gem)box.append(labeled('破裂狀態',drop('fracture',[['','不限破裂'],['true','有破裂'],['false','沒有破裂']],this.fracture,value=>{
      this.fracture=value;this.changed()
    })))
    precisionPanel(this)
    this.extras()
    this.rows()
    this.describe()
  }

  describe(){
    const text=id=>$(id)?.selectedOptions[0]?.textContent.replace(/^預設 · /,'')
    const parts=[]
    if($('candidate'))parts.push(text('candidate'))
    if($('preset')&&$('preset').value!=='filters.preset_pseudo')parts.push(text('preset'))
    if($('scope'))parts.push(text('scope'))
    if($('tolerance'))parts.push('容差 '+text('tolerance'))
    if(this.fracture)parts.push(text('fracture'))
    parts.push(text('status'))
    if($('currency').value||!$('scope'))parts.push(text('currency'))
    if(!this.sheet?.bulk&&$('listed').value)parts.push(text('listed'))
    if($('corrupted')?.value)parts.push(text('corrupted'))
    for(const el of $('extra').querySelectorAll('input')){
      if(el.value==='')continue
      const label=el.closest('label').firstChild.textContent.replace(/^最低/,'').replace('物品等級','物等')
      parts.push(label+' ≥ '+el.value)
    }
    const summary=$('filterValues'),values=parts.filter(Boolean)
    const label=values.join(' ／ ')
    if(summary.title===label)return
    summary.title=label
    summary.replaceChildren(...values.map(value=>node('span',value)))
  }

  // 同一物品、同一條件組調整容差時，只重算詞綴上下限。
  retune(tolerance){
    const before=this.sheet
    const scope=$('scope')?.value
    const advanced=$('advanced').open
    const extra=Array.from(document.querySelectorAll('#extra input,#extra select,#precisionBox input[type=number]'),el=>[el.id,el.value])
    const rows=[...this.rowMap.entries()].filter(([stat])=>!stat.custom)
    const fields=document.querySelector('.entryFields'),scroll=fields.scrollTop
    const expanded=Array.from(document.querySelectorAll('#mods details[data-group][open]'),el=>el.dataset.group)
    this.reparse({tolerance,presetId:before.preset.id,candidate:before.candidate})
    if(!this.sheet||this.sheet.preset?.id!==before.preset.id)return
    if(scope&&$('scope')&&$('scope').value!==scope){
      $('scope').value=scope
      this.sheet.preset.filters.searchRelaxed.disabled=scope==='exact'
    }
    let i=0
    for(const [stat,controls] of this.rowMap){
      if(stat.custom)continue
      const pair=rows[i++]
      if(!pair||pair[0].statRef!==stat.statRef||pair[0].text!==stat.text)continue
      const mode=pair[1].mech?.value
      if(mode&&controls.mech&&controls.mech.value!==mode&&this.sheet.mod.mechanismOptions(stat,this.sheet.item).includes(mode)){
        markStat(this.sheet,stat,mode)
      }
      stat.disabled=pair[0].disabled
    }
    for(const stat of this.custom)this.enforceUnique(stat)
    this.sync()
    for(const [id,value] of extra){
      const el=$(id)
      if(!el||el.value===value)continue
      el.value=value
      if(el.tagName==='SELECT')el.onchange()
      else el.oninput()
    }
    $('advanced').open=advanced
    for(const el of document.querySelectorAll('#mods details[data-group]'))el.open=expanded.includes(el.dataset.group)
    fields.scrollTop=scroll
    this.changed()
  }

  extras(){
    const sheet=this.sheet,box=$('extra'),f=sheet.preset?.filters
    const add=(label,id,value,key)=>{
      const input=node('input')
      input.type='number';input.min=0;input.max=999;input.placeholder='不限';input.id=id
      if(value!==undefined&&Number.isFinite(value))input.value=value
      input.oninput=()=>{
        if(key){
          const row=f[key]
          row.disabled=!input.value
          if(input.value)row.value=Number(input.value)
          if(row.max!==undefined&&row.max<row.value)row.max=row.value
        }else this.edits[id]=input.value
        this.changed()
      }
      box.append(labeled('最低'+label,input))
    }
    for(const [key,label] of Object.entries(numericLabels)){
      if(key==='quality'&&sheet.originalQuality!==undefined)continue
      const row=f?.[key]
      const id=({itemLevel:'ilvl',gemLevel:'level'})[key]||key
      if(row&&typeof row==='object'&&'disabled' in row)add(label,id,row.disabled?undefined:row.value,key)
      else if(id==='ilvl'&&sheet.lvl)add(label,id)
      else if(id==='level'&&sheet.gem)add(label,id,sheet.simple?sheet.level||undefined:undefined)
      else if(id==='quality'&&sheet.quality)add(label,id,sheet.simple?sheet.quality:undefined)
    }
    if(f?.corrupted||sheet.gem||sheet.lvl||sheet.unique||sheet.rare){
      const v=f?.corrupted?String(f.corrupted.value):sheet.corrupted?'true':sheet.waystone?'false':''
      const sel=drop('corrupted',[['','不限'],['false','未汙染'],['true','已汙染']],v,value=>{this.edits.corrupted=value;this.changed()})
      box.append(labeled('汙染狀態',sel))
    }
    $('advanced').hidden=!box.childElementCount
    $('advanced').open=false
  }

  rows(){
    const s=this.sheet,box=$('mods')
    const opened=[...box.querySelectorAll('details[open]')].map(el=>el.dataset.group)
    box.replaceChildren();this.rowMap.clear()
    const stats=s.simple?[]:allRows(s)
    const rendered=[]
    for(const [key,title] of groups){
      const rows=stats.filter(row=>rowGroup(row)===key)
      if(!rows.length)continue
      const block=node('details','','statGroup')
      block.dataset.group=key
      block.open=opened.includes(key)||key!=='raw'||rows.some(r=>!r.disabled)
      const head=node('summary')
      const groupTitle=this.trade?.atlas&&key==='pseudo'?'偽屬性（合計）':title
      head.append(node('span',groupTitle+' · '+rows.length),node('small','下限　／　上限'))
      block.append(head)
      for(const stat of rows)block.append(this.makeRow(stat))
      rendered.push(block)
    }
    this.added=(s.simple?s.mods:s.supplement||[]).map(m=>({
      text:m.text,disabled:true,tradeId:m.ids||[m.id],tag:m.kind,statRef:m.text,
      roll:m.value==null?undefined:{value:m.value,min:m.value>=0?m.value:undefined,max:m.value<0?m.value:undefined}
    }))
    if(this.added.length){
      rendered.push(node('h3','手動比對詞綴　／　下限與上限'))
      for(const st of this.added)rendered.push(this.makeRow(st,true))
    }
    this.count=null
    this.customBox=null
    if(rendered.length)this.addSummary()
    box.append(...rendered)
    for(const stat of this.custom)this.appendCustom(stat)
    if(s.recognizedOnly?.length){
      const more=node('details','','unknown')
      more.append(node('summary','已辨識 · 無對應交易條件 · '+s.recognizedOnly.length))
      for(const text of s.recognizedOnly)more.append(node('div',text))
      box.append(more)
    }
    if(s.unmatched?.length){
      const more=node('details','','unknown')
      more.append(node('summary','未辨識的詞綴 · '+s.unmatched.length))
      for(const text of s.unmatched){
        const line=node('div',text)
        if(this.trade?.atlas&&typeof text==='string')line.append(button('查詞庫',()=>{
          $('addAffix').click()
          this.picker.inspect(text.replace(/[+\d.%#]+/g,' ').trim().slice(0,100))
        },'link'))
        more.append(line)
      }
      box.append(more)
    }
    this.sync()
  }
  addSummary(){
    if(this.count)return
    const bar=node('div','','statSummary')
    this.count=node('span')
    bar.append(this.count,button('取消全選',()=>{
      for(const stat of this.rowMap.keys())stat.disabled=true
      this.sync();this.changed()
    },'link'))
    $('mods').prepend(bar)
  }
  appendCustom(stat){
    if(!this.customBox){
      this.addSummary()
      this.customBox=node('details','','statGroup customGroup')
      this.customBox.dataset.group='custom'
      const head=node('summary')
      head.append(node('span','自選詞綴'),node('small','下限　／　上限'))
      this.customBox.append(head)
      this.count.parentElement.after(this.customBox)
    }
    this.customBox.open=true
    this.customBox.append(this.makeRow(stat,true))
    this.enforceUnique(stat)
  }
  removeCustom(stat){
    const {row}=this.rowMap.get(stat)
    this.custom=this.custom.filter(s=>s!==stat)
    this.rowMap.delete(stat)
    row.remove()
    if(!this.custom.length){
      this.customBox.remove()
      this.customBox=null
      if(!this.rowMap.size){
        this.count.parentElement.remove()
        this.count=null
      }
    }
    this.sync();this.changed()
  }
  addEntries(entries){
    let first
    for(const entry of entries){
      const match=s=>sameTradeIds(s.tradeId,entry.ids)
      const existing=this.custom.find(match)||[...this.rowMap.keys()].find(match)
      const stat=existing||extraRow(entry)
      if(!existing){
        this.custom.push(stat)
        this.appendCustom(stat)
      }else{
        stat.disabled=false
        this.enforceUnique(stat)
      }
      const controls=this.rowMap.get(stat)
      const group=controls.row.closest('details')
      if(group)group.open=true
      first??=controls
    }
    this.sync();this.changed()
    if(first){
      const narrow=matchMedia('(max-width:810px)').matches
      first.row.scrollIntoView({block:narrow?'center':'nearest'})
      const focus=narrow?first.ck:first.fields[0]||first.ck
      focus.focus({preventScroll:true})
    }
  }
  query(league,shared={}){
    if(!this.sheet)throw Error('請先貼上物品。')
    for(const el of document.querySelectorAll('#mods input:enabled,#extra input:enabled,#precisionBox input:enabled')){
      if(el.closest('[hidden]'))continue
      if(!el.checkValidity()){
        for(let d=el.closest('details');d;d=d.parentElement.closest('details'))d.open=true
        el.reportValidity();throw Error('請檢查篩選數值。')
      }
    }
    const mods=this.added.filter(m=>!m.disabled&&m.tradeId.length===1).map(m=>({id:m.tradeId[0],min:m.roll?.min,max:m.roll?.max}))
    const custom=[...this.custom,...this.added.filter(m=>m.tradeId.length>1)]
    const o={...this.edits,rarity:$('priceRarity').value,fracture:this.fracture,mods,custom,status:$('status').value,currency:$('currency').value,listed:this.sheet.bulk?'':$('listed').value}
    if(this.sheet.simple)for(const id of ['ilvl','quality','level','corrupted'])if($(id))o[id]=$(id).value
    return plan(this.sheet,league,{...o,...shared})
  }
}
