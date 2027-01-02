import {summarize,money} from './core.mjs'
import {globalLink} from './realm.mjs'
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
  return {game:query.game,league:query.league,body,...(query.realm==='intl'?{realm:'intl'}:{}),...(query.finder===true?{finder:true}:{})}
}
// 卡片標題可自由改名。只有已辨識的傳奇才應把名稱交給市集，稀有裝仍依可交易條件搜尋。
export function watchTarget(query,item,sheet={}){
  const rules=rulesFor(query),q=rules.body.query
  const name=(item?item.name:sheet.name)?.trim()
  const base=item?(item.base||item.baseType):sheet.base
  const rarity=q.filters.type_filters?.filters?.rarity?.option
  const unique=item?(item.rarity?/^(unique|傳奇)$/i.test(item.rarity):rarity==='unique'):sheet.unique
  const hidden=item?item.flags?.includes('未鑑定'):sheet.unid
  if(query.realm!=='intl'&&name&&unique&&!hidden&&q.filters.misc_filters?.filters?.identified?.option!=='false'){
    q.name=name
    if(base)q.type=base
  }
  return {...rules,op:'search'}
}

// 舊版從掛單建立的追價可能只存了底材和標題。僅在同代資料有相同傳奇和底材時補正一次。
export function needsWatchName(w){
  const q=w.body?.query
  return !w.identity&&!!q?.type&&!q.name&&!!w.title&&w.title!==q.type&&
    q.filters?.type_filters?.filters?.rarity?.option==='unique'&&
    q.filters?.misc_filters?.filters?.identified?.option!=='false'
}
export function repairWatchName(w,catalog){
  if(!needsWatchName(w))return w
  const q=w.body.query
  if(!catalog?.[w.game]?.some(([, , ,items])=>items.some(([base,name])=>base===q.type&&name===w.title)))return w
  return {...w,identity:1,body:{...w.body,query:{...q,name:w.title}},
    history:w.history.map(shot=>({...shot,baseOnly:true}))}
}

export function makeWatch(query,{title,coin,limit,summary=[],category='',prior,exactBase='',unlocked=[]}){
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
  return {...rules,identity:1,key:prior?.key||crypto.randomUUID(),title:title.trim(),coin,limit:max,
    ...(Array.isArray(unlocked)&&unlocked.length?{unlocked:unlocked.map(r=>({ids:r?.ids,value:r?.value}))}:{}),
    summary:summary.filter(s=>typeof s==='string').slice(0,65).map(s=>s.slice(0,160)),category,history:same?prior.history.slice(0,32):[],paused:prior?.paused||false}
}
export function restoreWatch(raw){
  if(!raw||!raw.key||!/^[a-f0-9-]{36}$/i.test(raw.key)||!Array.isArray(raw.history)||!Array.isArray(raw.summary))throw Error('無效紀錄。')
  const history=raw.history.filter(p=>p&&Number.isFinite(p.at)&&(p.min===null||p.min>0&&Number.isFinite(p.min))&&p.count>=0)
  const restored=makeWatch({...raw,op:'search'},{...raw,prior:{...raw,history}})
  if(Number.isSafeInteger(raw.lockCount)&&raw.lockCount>=0)restored.lockCount=raw.lockCount
  if(needsWatchName(raw))delete restored.identity
  return restored
}
export function watchJob(w,capped=true){
  const rules=rulesFor({...w,op:'search'})
  const {game,league,body}=rules
  const price={option:w.coin}
  if(capped)price.max=w.limit
  body.query.filters.trade_filters.filters.price=price
  const url=w.realm==='intl'?globalLink({...rules,op:'search'}):'https://pathofexile.tw/'+(game===2?'trade2/search/poe2/':'trade/search/')+encodeURIComponent(league)+'?q='+encodeURIComponent(JSON.stringify(body))
  return {...rules,op:'search',url}
}
export function matchingOffers(w,rows,capped=false){
  const name=w.body.query.name
  const eligible=filterListings(w,rows).filter(r=>r.currency===w.coin&&(!capped||r.amount/r.units<=w.limit)&&
    (typeof name!=='string'||!name||!r.item?.name||r.item.name===name))
  // 單次查價的 seller 編號會重用。跨批只用桌面端在這次執行期間產生的匿名代號。
  return summarize(eligible.map(r=>r.watchId?{...r,seller:r.watchSeller||r.watchId}:r))[0]
}

// 初次取低價，收到即時訊號改取最新一批，避免第十一名以後的新掛單被低價頁擋住。
export function liveBatch(w,msg,previous,now=Date.now()){
  const first=msg.rows||[]
  const keys=Array.isArray(msg.watchIds)?msg.watchIds:[]
  const ids=new Set(keys)
  const partial=msg.total>first.length
  const incoming=new Set([...keys.slice(0,msg.sample??first.length),...first.map(row=>row.watchId)])
  const items=new Set(first.map(r=>r.watchItem).filter(Boolean))
  const carry=previous&&partial?previous.rows.filter(row=>
    row.watchId&&!incoming.has(row.watchId)&&!items.has(row.watchItem)&&
    now-row.seen<15*60*1000&&(ids.has(row.watchId)||msg.total>keys.length)):[]
  const rows=[...first.map(row=>({...row,seen:now})),...carry].slice(0,100)
  const offers=matchingOffers(w,rows,true)?.listings.filter(row=>row.item)||[]
  if(previous){
    const byItem=new Map(previous.rows.filter(r=>r.watchItem).map(r=>[r.watchItem,r]))
    const seen=new Map(previous.rows.map(r=>[r.watchId,r]))
    for(const row of offers){
      if(!row.watchId||!incoming.has(row.watchId))continue
      const old=seen.get(row.watchId)||byItem.get(row.watchItem)
      if(old?.currency===row.currency&&row.price<old.amount/old.units)row.change='降價'
      else if(!old&&!previous.keys.includes(row.watchId))row.change='新增'
    }
  }
  return {rows,offers,keys,at:now,total:msg.total??rows.length}
}
export function snapshot(w,rows,at=Date.now(),capped=false){
  const matches=matchingOffers(w,rows,capped)
  return {at,min:matches?.min??null,median:matches?.median??null,count:matches?.listings.length||0,ceiling:capped?w.limit:null}
}
export function verdict(w,shot){
  const previous=w.history.find(p=>!p.baseOnly&&p.min!=null)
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
