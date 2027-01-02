import {affixIndex} from './affixes.mjs'
import {button,node,drop} from './ui.mjs'
import {english} from './locale.mjs'
import {lockDraft,lockName,describeLock,applyLocks} from './watch-locks.mjs'

const tr=(zh,en)=>english?en:zh
const extraTags=q=>{
 const type=q.filters.type_filters?.filters||{},misc=q.filters.misc_filters?.filters||{}
 const state=(k,y,n)=>misc[k]?.option==='true'?y:misc[k]?.option==='false'?n:''
 return [({rare:'稀有',unique:'傳奇',normal:'普通',magic:'魔法',nonunique:'非傳奇'})[type.rarity?.option],
  state('identified','已鑑定','未鑑定'),state('corrupted','已汙染','未汙染'),state('fractured_item','有破裂','沒有破裂'),
  q.filters.trade_filters?.filters?.indexed?.option].filter(Boolean)
}

export function lockEditor(seed,trade,picker,warning,preview){
 const {query,prior}=seed,index=affixIndex(trade)
 const draft=lockDraft(query,index,seed.item,prior?.unlocked)
 const section=node('section','','watchLocks'),top=node('div','','watchLocksHead')
 const title=node('strong'),list=node('div','','watchLockList')
 let dirty=false
 const add=button(tr('＋ 自選詞綴','+ Add modifier'),()=>{
  const rows=draft.rows.map(r=>({tradeId:r.ids,disabled:!r.checked}))
  picker.open(trade,query.game,rows,{index,commit:entries=>{
   if(!section.isConnected)return
   try{draft.pick(entries);render();change();list.lastElementChild?.scrollIntoView({block:'nearest'})}
   catch(e){warning.textContent=e.message}
  }})
 },'chip')
 add.id='watchAddAffix'
 top.append(title,add)
 section.append(top,node('small',tr('勾選後必須符合。詞綴不填數值只查有無，裝備數值需填下限或上限。','All checked conditions are required. Leave modifier bounds blank for presence only. Gear stats need at least one bound.')),list)
 if(draft.skipped)section.append(node('small',tr('掛單另有 '+draft.skipped+' 條無法可靠對應，未自動加入。可用「自選詞綴」核對。',draft.skipped+' listing lines could not be matched. Use Add modifier to review.')))
 if(draft.fixed.length)section.append(node('small',tr('保留原條件組，不拆開調整。','Original groups retained. ')+draft.fixed.join('、')))
 function count(){
  title.textContent=tr('鎖定詞綴','Required modifiers')+'　'+draft.rows.filter(r=>r.checked).length+' / '+draft.rows.length
 }
 function summary(){
  if(!dirty&&seed.summary?.length)return seed.summary
  return [...extraTags(query.body.query),...draft.rows.filter(r=>r.checked).map(describeLock),...draft.fixed]
 }
 function change(){
  dirty=true;warning.textContent='';count();preview(summary())
 }
 function render(){
  list.replaceChildren()
  count()
  if(!draft.rows.length)list.append(node('small',tr('尚未指定詞綴，可從詞庫加入。','No modifiers yet. Add one from the catalog.')))
  let previous=''
  for(const row of draft.rows){
   if(row.kind==='listing'&&previous!==row.kind){
    list.append(node('strong',tr('從這筆掛單挑選','From this listing'),'watchLockFrom'))
   }
   if(row.kind==='added'&&previous!==row.kind)list.append(node('strong',tr('自選詞綴','Added modifiers'),'watchLockFrom'))
   previous=row.kind
   const line=node('div','','watchLockRow'),label=node('label'),ck=node('input'),fields=[]
   line.dataset.stat=row.ids[0]
   ck.type='checkbox';ck.checked=row.checked
   const text=lockName(row),caption=node('span',text)
   if(row.listed!==undefined)caption.append(node('small',row.listed===true?tr('掛單有此詞','On listing'):tr('掛單數值 ','Listed ')+row.listed))
   if((row.entry.label.match(/#/g)||[]).length>1)caption.append(node('small',tr('多數值請依交易站的平均值填寫','Use the trade site average')))
   label.append(ck,caption);line.append(label)
   if(row.numeric){
    for(const [k,edge] of [['min',tr('下限','Min')],['max',tr('上限','Max')]]){
     const input=node('input')
     input.type='number';input.step='any';input.placeholder=edge;input.value=row.value[k]??''
     input.setAttribute('aria-label',text+' '+edge)
     input.oninput=()=>{
      row.value[k]=input.value===''?undefined:input.valueAsNumber
      row.edited=true;change()
     }
     const wrap=node('div','','watchBound')
     wrap.append(node('small',edge),input)
     line.append(wrap);fields.push(input)
    }
   }else if(row.entry.options){
    const input=drop('',row.entry.options.map(([v,s])=>[String(v),s]),String(row.value.option),v=>{
     row.value.option=row.entry.options.find(([key])=>String(key)===v)[0]
     row.edited=true;change()
    })
    input.setAttribute('aria-label',text);line.append(input);fields.push(input)
   }else line.append(node('small',tr('只需具備','Presence only')))
   const sync=()=>{
    row.checked=ck.checked;line.classList.toggle('locked',ck.checked)
    for(const f of fields)f.disabled=!ck.checked
   }
   sync();ck.onchange=()=>{sync();change()};list.append(line)
  }
 }
 render()
 // 舊卡可能只有查詢本體。先由實際條件補預覽，玩家儲存前不動原卡與歷史。
 if(!seed.summary?.length)preview(summary())
 return {section,apply(part){
  if(!dirty)return {query:part,summary:summary(),unlocked:prior?.unlocked||[],selected:draft.rows.filter(r=>r.checked)}
  const bad=list.querySelector('input:enabled:invalid')
  if(bad){bad.focus();throw Error(tr('請檢查詞綴數值。','Check modifier values.'))}
  return {...applyLocks(part,draft),summary:summary()}
 }}
}
