import {summarize,money} from './core.mjs'
import {formatQueryBody} from './analysis.mjs'
import {filterListings} from './equipment.mjs'
export const watchCoins=['divine','chaos','exalted','regal','alch','vaal','mirror']
export const watchUnit=k=>money[k]||k
export function rulesFor(query){
  if(!query||query.op!=='search'||![1,2].includes(query.game))throw Error('請先貼上要追價的裝備。大宗交換不支援即時搜尋。')
  const body=formatQueryBody(query)
  const q=body.query
  if(!q||!q.name&&!q.type&&!q.filters?.type_filters?.filters?.category)throw Error('請設定裝備名稱、底材或類別。')
  if(typeof query.league!=='string'||!query.league.trim()||query.league.length>60||/[/\\?#\x00-\x1f]|^\.+$/.test(query.league))throw Error('請確認聯盟。')
  if(!q.filters||!Array.isArray(q.stats)||JSON.stringify(body).length>30000)throw Error('查價條件不完整或過長。')
  if(!['available','online','securable','any'].includes(q.status?.option))throw Error('請確認掛單狀態。')
  body.sort={price:'asc'}
  return {game:query.game,league:query.league,body,...(query.finder===true?{finder:true}:{})}
}
export function makeWatch(query,{title,coin,limit,summary=[],category='',prior,exactBase=''}){
  const rules=rulesFor(query)
  const max=Number(limit)
  if(!title?.trim()||title.length>64)throw Error('請填寫 64 字內的追價名稱。')
  if(!Number.isFinite(max)||max<.000001||max>1e9)throw Error('最高單價需介於 0.000001 與 10 億。')
  if(!watchCoins.includes(coin))throw Error('請選擇單一計價通貨。')
  const q=rules.body.query
  if(exactBase)q.type=exactBase
  const group=q.filters.trade_filters??={filters:{}}
  group.filters.price={option:coin}
  const same=prior&&prior.coin===coin&&prior.game===rules.game&&prior.league===rules.league&&!!prior.finder===!!rules.finder&&JSON.stringify(prior.body)===JSON.stringify(rules.body)
  return {...rules,key:prior?.key||crypto.randomUUID(),title:title.trim(),coin,limit:max,
    summary:summary.filter(s=>typeof s==='string').slice(0,65).map(s=>s.slice(0,160)),category,history:same?prior.history.slice(0,32):[],paused:prior?.paused||false}
}
export function restoreWatch(raw){
  if(!raw||!raw.key||!/^[a-f0-9-]{36}$/i.test(raw.key)||!Array.isArray(raw.history)||!Array.isArray(raw.summary))throw Error('無效紀錄。')
  const history=raw.history.filter(p=>p&&Number.isFinite(p.at)&&(p.min===null||p.min>0&&Number.isFinite(p.min))&&p.count>=0)
  return makeWatch({...raw,op:'search'},{...raw,prior:{...raw,history}})
}
export function watchJob(w,capped=true){
  const rules=rulesFor({...w,op:'search'})
  const {game,league,body}=rules
  const price={option:w.coin}
  if(capped)price.max=w.limit
  body.query.filters.trade_filters.filters.price=price
  const url='https://pathofexile.tw/'+(game===2?'trade2/search/poe2/':'trade/search/')+encodeURIComponent(league)+'?q='+encodeURIComponent(JSON.stringify(body))
  return {...rules,op:'search',url}
}
export function matchingOffers(w,rows,capped=false){
  return summarize(filterListings(w,rows).filter(r=>r.currency===w.coin&&(!capped||r.amount/r.units<=w.limit)))[0]
}
export function snapshot(w,rows,at=Date.now(),capped=false){
  const matches=matchingOffers(w,rows,capped)
  return {at,min:matches?.min??null,median:matches?.median??null,count:matches?.listings.length||0,ceiling:capped?w.limit:null}
}
export function verdict(w,shot){
  const previous=w.history.find(p=>p.min!=null)
  if(shot.min==null)return {met:false,label:shot.ceiling!=null?'本次查無預算內掛單':'本次查無掛單',delta:null}
  const delta=previous?Number((shot.min-previous.min).toPrecision(10)):null
  const met=shot.min<=w.limit
  const label=met?(previous?.min>w.limit?'首次降到目標內':delta<0?'目標內再降價':'符合目標'):delta<0?'最低價下降':'尚未達標'
  return {met,label,delta}
}
export function pushSample(w,shot){
  const result=verdict(w,shot)
  w.history=[shot,...w.history].slice(0,32)
  return result
}
