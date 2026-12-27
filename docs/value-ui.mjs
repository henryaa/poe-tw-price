import {button,check,labeled,node,amount,native,send,readSetting,store,toast} from './ui.mjs'
import {international} from './realm.mjs'
import {shortCoin,rateBook,hourlyTask} from './board.mjs'
import {scaleSettings,scaleCoins,limits,priceTier} from './value-scale.mjs'

const key='valueScale2',marks=new WeakMap()
let settings=scaleSettings(readSetting(key,null))
let latest,requested
const currentRates=league=>latest?.league===league?
  rateBook(new Map([[hourlyTask(league).key,latest]]),league).rates:null
export function requestScale(id,league,coin){
  if(!native||international||!league||!scaleCoins.includes(coin))return
  if(latest?.league===league&&Date.now()-latest.time<60000)return
  if(requested?.league===league&&requested.id===id&&Date.now()-requested.time<60000)return
  requested={id,league,time:Date.now()}
  send({action:'exchangeValue',id,game:2,league})
}
export function acceptRates({league,hourly}){
  if(!league||!Array.isArray(hourly)||international)return
  latest={league,hourly,time:Date.now()}
  refresh()
}
function paint(tag){
  const data=marks.get(tag)
  if(!data)return
  const {price,coin,league,rates}=data
  const q=priceTier(price,coin,rates||currentRates(league),settings)
  tag.hidden=!q.level
  if(tag.hidden){tag.textContent='';return}
  const unit=shortCoin(q.coin)
  tag.dataset.level=q.level
  tag.textContent=(rates?'最低價 · ':'')+unit+' 檔'+(coin===q.coin?'':' · ≈ '+amount(q.price)+' '+unit)
  tag.title='依工具中的價位顯示設定分檔，保留原始掛價。'
}
function refresh(){
  for(const tag of document.querySelectorAll('.scaleMark'))paint(tag)
}
export function scaleMark(host,price,coin,league,rates=null){
  if(international||(!scaleCoins.includes(coin)&&!(coin==='chance'&&rates?.has(coin))))return
  const tag=node('small','','scaleMark')
  marks.set(tag,{price,coin,league,rates})
  paint(tag)
  host.append(tag)
}

export function scaleOptions(host){
  const boxes=new Map(),inputs=new Map()
  const choices=node('div','','flex'),thresholds=node('div','','pair')
  const status=node('small')
  function draw(){
    const names=settings.coins.map(c=>shortCoin(c))
    status.textContent=names.join(' → ')+'　·　'+names.at(-1)+' 接收其餘價位'
    for(const [c,input] of inputs){
      input.value=settings[c]
      input.disabled=!settings.coins.includes(c)||c===settings.coins.at(-1)
    }
    for(const [c,box] of boxes)box.checked=settings.coins.includes(c)
  }
  function save(next){
    const value=JSON.stringify(next)
    store(key,value)
    if(store(key)===value){settings=next;refresh()}
    else toast('無法儲存價位設定。')
    draw()
  }
  for(const c of scaleCoins){
    const label=check(shortCoin(c),false,()=>{
      const coins=scaleCoins.filter(k=>boxes.get(k).checked)
      if(!coins.length){toast('至少保留一種通貨。');draw();return}
      save({...settings,coins})
    })
    const el=label.querySelector('input')
    el.id='scale-'+c
    boxes.set(c,el);choices.append(label)
    if(!limits[c])continue
    const input=node('input')
    input.id='threshold-'+c
    input.type='number';input.step='any'
    input.min=limits[c][0];input.max=limits[c][1]
    input.onchange=()=>{
      const n=input.valueAsNumber
      if(!Number.isFinite(n)||!input.checkValidity()){
        toast('請輸入範圍內的門檻。 '+input.min+' – '+input.max);draw();return
      }
      save({...settings,[c]:n})
    }
    inputs.set(c,input)
    thresholds.append(labeled(shortCoin(c)+' 檔最低金額',input))
  }
  host.append(node('h3','價位顯示'),node('p','勾選要顯示的通貨，共七種組合。由左至右比對門檻，最後一檔無下限。'),
    choices,status,thresholds,node('small','僅在星衡顯示。查價採同聯盟分時匯率，整頁掃價沿用該頁匯率。缺匯率顯示原幣，不更動掛價、排序或追價。'),
    button('恢復預設',()=>save(scaleSettings()),'secondary'))
  draw()
}
