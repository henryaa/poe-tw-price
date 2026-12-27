import {formatQueryBody} from './analysis.mjs'
import {summarize} from './core.mjs'
import {filterListings} from './equipment.mjs'

const clone=x=>JSON.parse(JSON.stringify(x))
function active(job){
  const body=formatQueryBody(job)
  body.query.stats=(body.query.stats||[]).filter(g=>!g.disabled&&g.filters?.length)
  return body
}
function withStats(body,groups){
  const next=clone(body)
  next.query.stats=groups.length?groups:[{type:'and',filters:[]}]
  return next
}
// 任一符合、排除、計數等條件組必須整組取下，拆開可能反而收緊原條件。
export function variations(body){
  const groups=body.query.stats
  const rows=[]
  for(const g of groups){
    const sets=g.type==='and'?g.filters.map(f=>[f]):[g.filters]
    for(const filters of sets){
      const rest=groups.flatMap(group=>{
        if(group!==g)return [group]
        const remaining=g.filters.filter(f=>!filters.includes(f))
        return remaining.length?[{...g,filters:remaining}]:[]
      })
      rows.push({filters,logic:g.type,body:withStats(body,rest)})
    }
  }
  return rows
}
export function relaxations(job){
  if(job.realm==='intl'||job.game!==2||job.op!=='search')return []
  const body=active(job),q=body.query,options=[]
  const add=(label,change)=>{
    const update=part=>{
      const body=active(part)
      change(body.query)
      return {...part,body,stoneMode:undefined}
    }
    const trial=update(job)
    if(job.parts)trial.parts=job.parts.map(update)
    options.push({label,trial})
  }
  const wider=query=>{
    let changed=false
    for(const g of query.stats)if(g.type==='and'||g.type==='count'){
      for(const {value:v} of g.filters){
        if(!v||v.option!=null)continue
        for(const key of ['min','max']){
          if(!Number.isFinite(v[key])||v[key]===0)continue
          // 負數也往外擴，不反轉減少詞綴的交易方向。
          const step=Math.abs(v[key])*.1
          v[key]=Number((v[key]+(key==='min'?-step:step)).toFixed(6))
          changed=true
        }
      }
    }
    return changed
  }
  if(wider(clone(q)))add('詞綴數值放寬 10%',wider)
  if(q.stats.length)add('不指定詞綴',query=>{query.stats=[{type:'and',filters:[]}]})
  if(q.filters?.trade_filters?.filters?.indexed)add('不限上架時間',query=>{delete query.filters.trade_filters.filters.indexed})
  if(['securable','online'].includes(q.status?.option))add('即時或在線',query=>{query.status.option='available'})
  return options
}
export function comparison(job,currency,base){
  if(job.realm==='intl'||job.game!==2||job.op!=='search'||job.parts||!currency)return []
  const body=active(job)
  const q=body.query
  const trade=(q.filters.trade_filters??={filters:{}}).filters
  if(trade.price?.option&&trade.price.option!==currency)return []
  trade.price={...trade.price,option:currency}
  const rows=variations(body)
  if(!rows.length)return []
  const plans=[{title:'全部條件',body},...rows]
  if(rows.length>1)plans.push({title:'不指定詞綴',body:withStats(body,[])})
  // 底材行情是獨立參考，不計入單詞價差。保留交易條件與指定稀有度。
  const type=q.type||base
  if(type&&!q.name&&typeof type==='string'){
    const reference=withStats(body,[])
    const rarity=q.filters.type_filters?.filters?.rarity
    reference.query.type=type
    reference.query.filters={trade_filters:clone(q.filters.trade_filters)}
    if(rarity)reference.query.filters.type_filters={filters:{rarity}}
    plans.push({title:'底材參考 · '+type,body:reference,reference:true})
  }
  return plans
}
export function sample(body,res,currency,finder=false){
  if(!Number.isInteger(res.total)||res.total<0||!Array.isArray(res.rows)||(!res.total&&res.rows.length))throw Error('掛單回應不完整')
  const rows=filterListings({body,finder},res.rows.slice(0,10)).filter(r=>r.currency===currency&&r.seller!=null&&!(r.seller<0))
  const group=summarize(rows)[0]
  return {total:res.total,count:group?.listings.length||0,median:group?.median}
}
export function difference(full,other){
  if(!full||!other||full.count<3||other.count<3)return null
  return full.median-other.median
}
