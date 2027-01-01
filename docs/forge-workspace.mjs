import {$,node} from './ui.mjs'
import {btn,div,small} from './forge-controls.mjs'

// 延用工作台、引導、模擬與裝備查詢共用的頁面編號。
const pages=['底材與目標','打造建議','材料與帳本','模擬與停損','賽季與工藝','巧匠引導','找半成品','花費預測']
const primary=[0,1,7]
export function navigation(f){
 const bar=$('forgeTabs')
 const extra=btn('進階工具',()=>{toggle(!bar.classList.contains('expanded'))})
 extra.id='forgeTools'
 const toggle=open=>{
  bar.classList.toggle('expanded',open)
  extra.setAttribute('aria-expanded',open)
 }
 const tabs=pages.map((name,i)=>{
  const b=btn(name,()=>f.jump(i))
  b.setAttribute('aria-pressed',i===f.page)
  b.dataset.page=i
  if(!primary.includes(i))b.classList.add('fgAdvanced')
  return b
 })
 bar.replaceChildren(...tabs,extra)
 toggle(!primary.includes(f.page))
 if(!primary.includes(f.page))extra.textContent=pages[f.page]
}

// 僅保留本次詞綴編輯，不回溯帳本、材料價格、預演物品或其他底材。
export function editing(f){
 const s=f.s,mode=f.mode
 if(f.edits?.plan!==s)f.edits={plan:s,past:[],future:[]}
 const {past,future}=f.edits
 const remember=(which=mode)=>{
  past.push({mode:which,rows:s[which].map(m=>({...m}))})
  if(past.length>24)past.shift()
  future.length=0
 }
 const step=(from,to,message)=>{
  const last=from.pop()
  if(!last)return
  to.push({mode:last.mode,rows:s[last.mode].map(m=>({...m}))})
  s[last.mode]=last.rows
  f.mode=last.mode
  f.word='';f.side=''
  f.revise(message)
 }
 const undo=btn('復原',()=>step(past,future,'已復原詞綴變更。'))
 const redo=btn('重做',()=>step(future,past,'已重做詞綴變更。'))
 undo.disabled=!past.length;redo.disabled=!future.length
 undo.title='復原上一次詞綴變更';redo.title='重做詞綴變更'
 const switchMode=which=>{
  f.mode=which;f.draw()
 }
 const choose=btn('設定目標 '+s.goals.length,()=>switchMode('goals'),mode==='goals')
 const actual=btn('實物與保詞 '+s.mods.length,()=>switchMode('mods'),mode==='mods')
 for(const b of [choose,actual])b.setAttribute('aria-pressed',b.classList.contains('fgMain'))
 return {remember,bar:div('fgEditing',choose,actual,undo,redo)}
}

// 起步範例與編輯器使用相同的詞池和階級。
export function starterPlans(f,reset,poolAt){
 const panel=div('fgStarters',node('h3','快速起步'),small('套用後可改詞綴和階級'))
 for(const [base,label,groups] of [
  ['沙誓便鞋','跑速混抗鞋',['MovementVelocity','ChaosResistance']],
  ['憶念之戒','生命混抗戒',['IncreasedLife','ChaosResistance']]
 ]){
  if(!f.bases.includes(base))continue
  const rows=poolAt(base,82)
  const goals=groups.map(group=>rows.find(m=>m.group===group&&m.tier===2))
  if(!goals.every(Boolean))continue
  const b=btn('',()=>reset(base,82,'starter',goals))
  b.append(node('b',label),small('T2 · '+goals.map(m=>m.text).join('、')))
  b.title=base+' · 稀有 · 物等 82'
  panel.append(b)
 }
 return panel
}
