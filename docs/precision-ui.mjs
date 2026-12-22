import {$,button,labeled,native,node} from './ui.mjs'
import {international} from './realm.mjs'
import {dimensions,tiers,minima,nextStone,tabletCost,dimensionsOf} from './precision.mjs'

const display=n=>n==null?'未知':String(n)
const rate=n=>Number.isInteger(n)?n+'%':'—'

function stonePanel(panel,box,stone){
  const {tier,values}=stone
  const tools=node('div','','precisionTools')
  tools.append(node('strong','T'+tier+' · 四項下限'))
  const auto=node('input')
  auto.type='checkbox'
  auto.id='stoneAuto'
  auto.checked=!!native&&!international&&Object.keys(values).length>0
  if(auto.checked)tools.append(labeled('零掛單時自動放寬',auto))
  const rows=node('div','','stoneLevels')
  const title=node('div','','stoneLine')
  title.append(node('span','比對方式'),...dimensions.map(([,name])=>node('span',name)),node('span',native&&!international?'掛單數':'官網'))
  rows.append(title)
  const select=mode=>{
    panel.edits.stoneMode=mode
    for(const el of rows.querySelectorAll('button'))el.setAttribute('aria-pressed',String(Number(el.dataset.mode)===mode))
  }
  for(const [mode,[name,percent]] of tiers.entries()){
    const limits=minima(stone,mode)
    const pick=button('',()=>{select(mode);panel.changed(true)},'stoneLine')
    pick.dataset.mode=mode
    pick.title=name+' · '+percent+'%'
    pick.append(node('strong',name),...dimensions.map(([id])=>node('span',rate(limits[id]))),node('span','—','stoneCount'))
    rows.append(pick)
  }
  select(0)
  box.append(tools,rows,node('small','精確為原值，相近取 85%，寬鬆取 70%，向下取整。缺值不設限。'))
  $('notice').textContent=Object.keys(values).length?'':'未取得四項數值，請核對階級與其他條件。'
}

export function precisionPanel(panel){
  const s=panel.sheet
  if(!s.waystone&&!s.tablet&&s.originalQuality===undefined)return
  const box=node('div')
  box.id='precisionBox'
  $('item').after(box)
  if(s.waystone){stonePanel(panel,box,s.waystone);return}
  const tablet=s.tablet
  const original=tablet?s.uses:s.originalQuality
  const current=tablet?'剩餘次數':'品質'
  $('name').append(node('span',' · '+current+' '+display(original)+(!tablet&&original!=null?'%':''),'originalValue'))
  const field=node('input')
  field.type='number';field.id=tablet?'uses':'quality'
  field.min='0';field.max='999';field.step='1';field.placeholder='不限'
  const preset=s.preset?.filters?.quality
  const initial=tablet?original:preset&&!preset.disabled?preset.value:undefined
  field.value=initial??''
  field.oninput=()=>{panel.edits[field.id]=field.value;panel.changed()}
  const put=n=>{field.value=n;field.oninput()}
  field.addEventListener('wheel',ev=>{
    if(ev.ctrlKey||ev.deltaY===0)return
    ev.preventDefault();ev.stopPropagation()
    const value=field.value===''?original??0:Number(field.value)
    put(Math.min(999,Math.max(0,value+Math.sign(-ev.deltaY))))
  },{passive:false})
  const reset=button(tablet?'原次數':'原品質',()=>put(original),'chip')
  reset.disabled=original==null
  box.className='precisionTools'
  box.append(labeled(tablet?'最低剩餘次數':'最低品質 %',field),reset)
  if(!tablet)box.append(button('≥20%',()=>put(20),'chip'))
  box.append(button('不限',()=>put(''),'chip'))
}

// 只有台服內建查詢的完整零掛單回應才可切換下一檔。
// 重用原查價按鈕與限流處理，保留手選詞綴、計價、聯盟、階級與汙染。
export function stoneResult(sheet,job,res){
  const mode=job.stoneMode
  if(!sheet.waystone||mode==null||!native||international)return false
  const row=document.querySelector('#precisionBox button[data-mode="'+mode+'"]')
  if(!row||row.getAttribute('aria-pressed')!=='true')return false
  row.querySelector('.stoneCount').textContent=String(res.total)
  if(!$('stoneAuto')?.checked)return false
  const next=nextStone(sheet.waystone,mode,res)
  if(next==null)return false
  const pick=document.querySelector('#precisionBox button[data-mode="'+next+'"]')
  if(!pick||$('price').disabled)return false
  pick.click()
  $('price').click()
  return true
}

export function offerPrecision(sheet,item,price,unit,amount){
  const line=node('small','','precisionLine')
  if(sheet.waystone){
    const values=dimensionsOf(item.properties||[])
    for(const [id,label] of dimensions)line.append(node('span',label+' '+rate(values[id])))
  }else if(sheet.tablet){
    const {uses,cost}=tabletCost(item,price)
    line.append(node('span','剩餘次數 '+display(uses)),node('span','每次成本 '+(cost===null?'未知':amount(cost)+' '+unit)))
  }else return null
  return line
}
