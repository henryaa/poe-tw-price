import {$,node} from './ui.mjs'
import {btn,div,small,txt,ex,pct} from './forge-controls.mjs'
import {satisfied,fits} from './forge-engine.mjs'
import {forgePool} from './forge-pool.mjs'

// 延用工作台、引導、模擬與裝備查詢共用的頁面編號。
const pages=['底材與目標','打造建議','材料與帳本','模擬與停損','賽季與工藝','巧匠引導','找半成品','花費預測']
const paths=[
 ['打造',[0,1,4,5]],
 ['估算',[6,7,3,2]]
]
function visit(f,page){
 if(f.page!==page||$('forgeInner').querySelector('.fgBridge'))f.jump(page)
}
export function navigation(f){
 if(!$('forgeTutorial')){
  const help=btn('做裝教學',()=>tutorial(f))
  help.id='forgeTutorial'
  help.setAttribute('aria-haspopup','dialog')
  $('forgeClose').before(help)
 }
 const bar=$('forgeTabs')
 // 保留按鈕與鍵盤焦點。重算時只更新選取狀態，避免重建導覽。
 if(!bar.childElementCount){
  for(const [name,order] of paths){
   const group=div('fgPath',node('span',name))
   group.setAttribute('role','group')
   group.setAttribute('aria-label',name)
   for(const i of order){
    const b=btn(pages[i],()=>visit(f,i))
    b.dataset.page=i
    b.setAttribute('aria-controls','forgeInner')
    if(i===4)b.id='forgeTools'
    group.append(b)
   }
   bar.append(group)
  }
 }
 for(const b of bar.querySelectorAll('[data-page]'))b.setAttribute('aria-pressed',+b.dataset.page===f.page)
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

// 教學與快速起步共用範例定義。切換示範只讀詞池，不會另開計畫。
const examples=[
 ['沙誓便鞋','跑速混抗鞋',['MovementVelocity','ChaosResistance']],
 ['憶念之戒','生命混抗戒',['IncreasedLife','ChaosResistance']]
]
export function starterPlans(f,reset,poolAt){
 const panel=div('fgStarters',node('h3','快速起步'),small('套用後可改詞綴和階級'))
 for(const [base,label,groups] of examples){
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

function lessonHint(f){
 const {mods,goals,budget}=f.s,a=f.selected
 const done=satisfied(mods,goals)
 const missing=goals.find(g=>!done.includes(g))
 const keep=mods.find(m=>!m.lock&&!m.fracture&&done.some(g=>fits(m,g)))
 if(f.changedText||f.s.unknown?.length)return '先重新貼裝，核對未辨識的詞綴，再決定下一手。'
 if(!goals.length)return mods.length?'已有實物，請先選想補的詞和最低階級。':'還沒選目標。先看下方範例，或貼上手邊的裝備。'
 if(f.error)return f.error
 if(!missing)return '目標已全部達成，先停手。確認實際數值，再結算材料費。'
 if(keep)return '已達標的「'+(keep.actual||keep.text)+'」還沒保留。先核對「實物與保詞」。'
 if(!mods.length)return '已選目標，尚未登記實物詞。動手前先核對底材、物等、稀有度和現有詞。'
 if(!a)return f.rescues?.length?'到「打造建議」比較補救路線，先確認會移除哪一條。':'先停手，核對空位、同組詞與保詞限制。'
 if(a.cost==null)return '「'+a.label+'」有材料缺價，先到「材料與帳本」補價。'
 if(budget!=null&&a.cost>budget)return '「'+a.label+'」需 '+ex(a.cost)+'，超過剩餘 '+ex(budget)+'，先停手。'
 return '待補「'+missing.text+'」。目前選擇「'+a.label+'」需 '+ex(a.cost)+'，'+(a.type==='clear'?'安全清位 ':'本手命中 ')+pct(a.p)+'，失詞風險 '+pct(a.risk)+'。'
}

function tutorial(f){
 if($('forgeLesson'))return
 const dialog=node('section')
 dialog.id='forgeLesson'
 dialog.setAttribute('open','')
 dialog.setAttribute('aria-labelledby','fgLessonTitle')
 const title=node('h2','做裝教學')
 title.id='fgLessonTitle'
 const hide=()=>{
  f.dialog.removeEventListener('cancel',back)
  f.dialog.removeEventListener('close',hide)
  dialog.remove()
  f.dialog.setAttribute('aria-labelledby','forgeTitle')
  if(f.dialog.open)$('forgeTutorial')?.focus({preventScroll:true})
 }
 const back=e=>{e.preventDefault();hide()}
 const close=btn('回工作台',hide)
 close.id='forgeLessonBack'
 const exit=btn('關閉',()=>f.dialog.close())
 const body=div('fgLessonBody'),steps=div('fgLessonSteps'),bottom=div('fgLessonNav')
 const note=txt(lessonHint(f))
 const s=f.s
 const progress=s.goals.length?'達標 '+satisfied(s.mods,s.goals).length+' / '+s.goals.length:'尚未設定目標'
 const status=div('fgLessonStatus',node('b',(f.trail?.length?'預演':'目前計畫')+' · '+s.base+'　'+progress),note)
 const demo=div('fgLessonPick')
 let example=s.base==='憶念之戒'?1:0,step=0
 const captions=['選目標','保好詞','算成本','做一手','補救']
 const go=page=>{
  hide()
  if(f.dialog.open)visit(f,page)
 }
 const draw=()=>{
  const [base,label,groups]=examples[example]
  const pool=forgePool(f.data,base,82)
  const [front,back]=groups.map(group=>pool.find(m=>m.group===group&&m.tier===2)?.text)
  const stat=example?'生命':'移速'
  const lessons=[
   ['從兩條 T2 目標開始',0,
    '空白計畫可在「快速起步」選「'+label+'」。已有裝備就按 Ctrl + Alt + C 複製進階說明，貼到「底材與目標」，核對物等和稀有度。',
    '在「設定目標」找「'+stat+'」，點詞名再選 T2。接著搜尋「混抗」，選一般後綴 T2。同組一般詞若已是 T1，也達標。'],
   ['先保住已有的'+stat,0,
    '假設'+base+'已有「'+front+'」。在「實物與保詞」核對實際階級，勾選「保詞」。只有實物確實破裂，才勾「破裂」。',
    '接著看後綴是否有空位。已有較低階的混抗會占用同組，不能直接再加一條。保詞只排除有風險的試算路線，不會鎖住遊戲內的詞。'],
   ['先算最多願意再花多少',2,
    '在「材料與帳本」填每件材料的 Ex 單價。到「模擬與停損」填剩餘預算，再到「花費預測」選整件或指定混抗，核對單輪手數與重買淨額。',
    '假設剩 12 Ex，每手花 3 Ex，最多再做 4 手。若要留 6 Ex 補救或重買，就只做 2 手。缺價先補齊，平均花費不保證能在預算內完成。'],
   ['看清楚這一手會改什麼',1,
    '假設稀有'+base+'已保留'+stat+'，仍缺混抗。若「打造建議」列出崇高石，先看空位和「比較權重」。前後綴都有空位時，新增的未必是後綴。',
    '看本手命中、失詞風險和材料費。清位成功只代表騰出位置。能接受風險才在遊戲操作一次，再回「材料與帳本」登記實付，重新貼裝。'],
   ['沒中混抗，該補還是停？',7,
    '若補到其他後綴，先貼回結果。仍有後綴空位時，重新核對可加詞的路線。若後綴已滿，就看「打造建議」能否安全清位，別直接用無效石碰運氣。',
    '在「花費預測」選指定混抗，看「補救步驟」和重買成本。沒有安全路線、可能失去'+stat+'或超出預算就停手。兩條都達標也可以收工。']
  ]
  const [topic,page,first,second]=lessons[step]
  const switchStep=n=>{step=n;draw();body.focus({preventScroll:true})}
  const pick=(name,active,click)=>{
   const b=btn(name,click)
   b.setAttribute('aria-pressed',active)
   return b
  }
  demo.replaceChildren(small('只看範例'),...examples.map(([,name],i)=>pick(name,example===i,()=>{example=i;draw()})))
  steps.replaceChildren(...captions.map((name,i)=>pick((i+1)+' '+name,step===i,()=>switchStep(i))))
  const target=div('fgLessonItem',node('b',base+' · 稀有 · 物等 82'),small('前綴 T2　'+front),small('後綴 T2　'+back))
  const visit=btn('前往'+pages[page],()=>go(page))
  body.replaceChildren(node('h3',topic),target,txt(first),txt(second),div('fgLessonGo',visit,
   ...(step===2?[btn('前往模擬與停損',()=>go(3))]:[])))
  body.scrollTop=0
  dialog.scrollTop=0
  const prev=btn('上一步',()=>switchStep(step-1))
  prev.disabled=step===0
  bottom.replaceChildren(prev,small('第 '+(step+1)+' 步，共 5 步'),step===4?btn('前往巧匠引導',()=>go(5),true):btn('下一步',()=>switchStep(step+1),true))
 }
 body.tabIndex=-1
 dialog.append(div('fgLessonTop',title,close,exit),status,demo,steps,body,bottom)
 f.dialog.setAttribute('aria-labelledby',title.id)
 f.dialog.addEventListener('cancel',back)
 f.dialog.addEventListener('close',hide)
 dialog.addEventListener('paste',e=>e.stopPropagation())
 f.dialog.append(dialog)
 draw()
 close.focus({preventScroll:true})
}
