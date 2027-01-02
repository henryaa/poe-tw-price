import {international} from './realm.mjs'
import {sentTrade} from './trade-pace.mjs'
import {gradeStyle} from './tiers.mjs'
export const $=id=>document.getElementById(id)
export const native=location.host==='xingheng.local'?window.chrome?.webview:null
export const repo='https://github.com/henryaa/poe-tw-price'
export const version='2.3.1'
const history=[]
export function record(line){
  if(line)history.push(new Date().toLocaleTimeString('zh-TW',{hour12:false})+'　'+line)
  if(history.length>20)history.shift()
  $('logText').textContent=['星衡 v'+version+'　'+(native?'Windows':'Web'),...history].join('\n')
}
export function clearLog(){history.length=0;record('')}
const localTrade=new Set(['price','more','watchPage','boardRates','exchangeValue','leagues','profile','locate','openLocated'])
export function send(msg){
  if(international&&localTrade.has(msg.action))return
  if(native)sentTrade(msg)
  return native?.postMessage(JSON.stringify(msg))
}
export const store=(key,value)=>{
  try{
    const shared=['settings','classicTheme','motion','lastReleaseCheck','availableRelease','skipRelease','game'].includes(key)
    key=(international&&!shared?'xingheng.intl.':'xingheng.tw.')+key
    if(value===undefined)return localStorage.getItem(key)
    if(value===null)localStorage.removeItem(key)
    else localStorage.setItem(key,value)
  }catch{}
}
export function readSetting(key,fallback){
  try{return JSON.parse(store(key))??fallback}catch{return fallback}
}
export function node(tag,text='',cls=''){
  const el=document.createElement(tag)
  el.textContent=text
  if(cls)el.className=cls
  return el
}
export function gradeTag(label){
  const tag=node('span',label,'tier '+gradeStyle(label))
  if(label.includes('推定'))tag.title='由本機詞綴資料推定。請以遊戲進階說明為準。'
  else if(label.includes('未知'))tag.title='未提供階級或有多種可能，請核對進階詞綴。'
  return tag
}
export function button(text,fn,cls=''){
  const b=node('button',text,cls)
  b.type='button';b.onclick=fn
  return b
}
export function choices(el,pairs,sel){
  el.replaceChildren(...pairs.map(([key,label])=>new Option(label,key)))
  if(pairs.some(([key])=>key===sel))el.value=sel
  return el
}
export function labeled(text,el){
  const label=node('label')
  label.append(node('span',text),el)
  return label
}
export function check(text,active,fn){
  const el=node('input')
  el.type='checkbox';el.checked=active
  el.onchange=()=>fn(el.checked)
  const label=node('label','','check')
  label.append(el,node('span',text))
  return label
}
export function drop(id,items,value,fn){
  const el=choices(node('select'),items,value)
  if(id)el.id=id
  if(fn)el.onchange=()=>fn(el.value)
  return el
}
export function go(url){
  if(international&&/^https:\/\/(?:www\.)?pathofexile\.tw\//i.test(url)){
    toast('已阻止跨服查詢，請確認交易伺服器。');return
  }
  if(native)send({action:'open',url})
  else window.open(url,'_blank','noopener,noreferrer')
}
export function showDialog(id){
  const dialog=$(id)
  if(!dialog.open)dialog.showModal()
}
export const amount=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:6})
export function setText(el,message){el.textContent=message;el.hidden=!message}
export function conditionText(row){
  const name=row.querySelector('label span')?.textContent||''
  const [min,max]=Array.from(row.querySelectorAll('input[type=number]'),f=>f.value)
  const type=row.querySelector('.affixType')?.textContent
  const mode=row.querySelector('select:not([data-edge])')?.selectedOptions[0]?.textContent
  const unit=type&&name.endsWith('（%）')&&(min||max)?'%':''
  const note=(min||max)&&row.querySelector('.tierNote')?.textContent
  return [type?type+' ·':'',unit?name.slice(0,-3):name,mode,note,min?'≥ '+min+unit:'',max?'≤ '+max+unit:''].filter(Boolean).join(' ')
}
export function error(message){setText($('error'),message)}
let noticeTimer
export function toast(message,persist=false){
  clearTimeout(noticeTimer)
  const parent=document.querySelector('dialog[open]')||document.body
  if($('toast').parentElement!==parent)parent.append($('toast'))
  setText($('toast'),message)
  if(!persist)noticeTimer=setTimeout(()=>setText($('toast'),''),4200)
}
export async function copyText(text){
  if(native){send({action:'copy',text});return}
  try{await navigator.clipboard.writeText(text);toast('已複製到剪貼簿。')}
  catch{toast('瀏覽器未允許複製，請選取文字自行複製。')}
}
