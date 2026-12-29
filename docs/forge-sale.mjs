// 《拾金》只估當前整件，不查預設目標或玩家資訊。交易碼依 data/affix-tw.json
// 台服快照。掛單還原見 forge-listing，賣家編號見 desktop/Trade.cs Query.Seller，
// 單價換算與同賣家去重沿用 forge-scout.scoutPrice 及 core.summarize。
import {request,summarize} from './core.mjs'
import {publicLink} from './analysis.mjs'
import {listingState} from './forge-listing.mjs'
import {fits} from './forge-engine.mjs'
import {scoutPrice} from './forge-scout.mjs'

const positive=n=>Number.isFinite(n)&&n>0
function issue(s){
 if(s?.realm!=null&&s.realm!=='tw'||s?.game!=null&&s.game!==2)return '只支援台服 PoE 2。'
 if(s?.rarity!=='rare'||typeof s.base!=='string'||!s.base.trim()||s.base.length>120||
  /[\x00-\x1f]/.test(s.base)||!Number.isInteger(s.level)||s.level<1||s.level>100)
  return '請提供稀有裝備的底材及物品等級。'
 if(s.block||s.unknown?.length||s.corrupted||s.mirrored||s.sanctified||s.unid||
  !Array.isArray(s.mods)||!s.mods.length||s.mods.some(m=>!m||m.forgemark||m.mark||m.level>s.level))
  return '請先核對完整實物，未辨識、待重鑄或受限制裝備不估價。'
 return ''
}
function domain(m){
 if(m.fracture||m.bloodforged)return 'fractured'
 if(m.desecrated||m.veiled)return 'desecrated'
 if(m.crafted||m.seasonEssence)return 'crafted'
 return 'explicit'
}

// 一般來源資料可能只提供 explicit 代碼，必須再核對相同雜湊的實際機制。
// 不可將查不到的破裂、工藝或褻瀆條件降為一般顯性條件。
function fieldFor(m,atlas){
 if(m.parts?.length!==1||m.legacy)return
 const part=m.parts[0]
 const code=/^(explicit|fractured|crafted|desecrated)\.(stat_\d+)$/.exec(m.tradeId||'')
 if(!code||code[1]!=='explicit'&&code[1]!==domain(m))return
 const id=domain(m)+'.'+code[2]
 if(!Object.hasOwn(atlas.entries,id)||atlas.notes?.[id]?.review)return
 if(part.bounds?.length===0)return {id,min:null}
 if(!positive(m.min)||/減少|降低/.test(part.label||''))return
 return {id,min:m.min}
}

export function saleQuery(s,league,trade){
 const error=issue(s)
 if(error)throw Error(error)
 const atlas=trade?.atlas
 if(trade?.international||trade?.realm!=null&&trade.realm!=='tw'||!atlas?.entries||atlas.realm!=='tw')
  throw Error('請先載入台服交易詞庫。')
 const byId=new Map(),omitted=[]
 for(const [index,m] of s.mods.entries()){
  const field=fieldFor(m,atlas)
  if(!field){omitted.push(m.text||m.label||'第 '+(index+1)+' 組詞綴');continue}
  // 同來源同碼的前後綴會合計。只合併數值下限，掛單仍逐組核對。
  if(!byId.has(field.id))byId.set(field.id,{id:field.id,min:null,goals:[]})
  const f=byId.get(field.id)
  if(field.min!=null)f.min=(f.min??0)+field.min
  f.goals.push(index)
 }
 const fields=[...byId.values()]
 if(!fields.length)throw Error('沒有可核對的台服單詞條件，已停止查詢。')
 const job=request({base:s.base.trim().replace(/（[^）]+）$/,''),rare:true},2,league,
  {status:'available',corrupted:'false',ilvl:s.level})
 const q=job.body.query
 q.filters.type_filters.filters.rarity.option='rare'
 q.stats[0].filters=fields.map(({id,min})=>min==null?{id}:{id,value:{min}})
 job.url=publicLink(job)
 return {job,omitted,fields}
}

// 保留空位本身的價值。額外詞、更高或更低階、換側、不同特殊來源均不混算。
function comparable(s,peer){
 if(peer.block||peer.unknown.length||peer.base!==s.base||peer.level<s.level||
  peer.rarity!=='rare'||peer.mods.length!==s.mods.length)return false
 const remaining=new Map(peer.mods.map(m=>[m.group,m]))
 for(const m of s.mods){
  const actual=remaining.get(m.group)
  if(!actual||!fits(actual,m)||!fits(m,actual)||actual.id!==m.id||actual.tier!==m.tier||
   domain(actual)!==domain(m)||!!actual.genesis!==!!m.genesis||!!actual.bloodforged!==!!m.bloodforged||
   actual.essence!==m.essence||actual.seasonEssence!==m.seasonEssence)return false
  remaining.delete(m.group)
 }
 return !remaining.size
}
// 使用者指定的掛價情境。indexed 需附時區，禁止依本機時區猜測刊登時間。
// 日期也需驗證，Date.parse 會把部分不存在的日期自動進位到下個月。
const hour=3600000
function listedTime(value){
 if(typeof value!=='string')return NaN
 const match=/^(\d{4})-(\d\d)-(\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/i.exec(value)
 if(!match||+match[2]<1||+match[2]>12||+match[3]<1||
   +match[3]>new Date(Date.UTC(+match[1],+match[2],0)).getUTCDate())return NaN
 return Date.parse(value)
}
// listingState 的 actual 可能是台服合計拆分後的區間；只有逐值可核對才比擲值。
// 不把技能名稱內的固定數字、進階說明的上下限或多行合計當成實際頂值。
function rolls(m){
 if(typeof m?.actual!=='string'||m.merged||!m.parts?.length)return
 const bounds=m.parts.flatMap(p=>p.bounds||[])
 if(!bounds.length)return
 const text=m.actual.normalize('NFKC').replace(/\(\s*[+-]?\d+(?:\.\d+)?\s*[-~–—至]\s*[+-]?\d+(?:\.\d+)?\s*\)/g,'')
 if(/[~～]/.test(text)||text.includes('合計拆分'))return
 const values=(text.match(/[+-]?\d+(?:\.\d+)?/g)||[]).map(Number)
 if(values.length!==bounds.length||bounds.some(([lo,hi],i)=>!(lo<=values[i]&&values[i]<=hi)))return
 return {values,top:bounds.map(([lo,hi],i)=>lo<hi&&values[i]===hi)}
}
function quality(s){
 const text=String(s.qualityText||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'')
 const match=/^(?:品質|quality|催化劑)(?:\(([^)]+)\))?:?\+?(\d+)%$/.exec(text)
 if(match)return (match[1]||'一般')+':'+Number(match[2])
 if(!text&&positive(s.quality))return (s.catalyst?.tag||'一般')+':'+s.quality
 return null
}
function precisionFor(s,partial){
 const targetQuality=quality(s)
 const target=s.mods.map(m=>({m,roll:rolls(m)}))
 const hasTop=target.some(t=>t.roll?.top.some(Boolean))
 const prefix=partial?'核心詞 · ':''
 const exactLabel=hasTop?'同擲值含頂值':'同實物數值'
 const labels=['寬階估值','同品質 · 寬階估值','同頂值','同頂值與品質',exactLabel,exactLabel+'與品質']
 function score(peer){
  const sameQuality=targetQuality!=null&&quality(peer)===targetQuality
  let exact=true,top=hasTop
  for(const {m,roll} of target){
   const other=peer.mods.find(x=>x.id===m.id&&x.group===m.group&&x.side===m.side)
   if(!other)return 0
   const observed=roll&&rolls(other)
   if(!observed||roll.values.some((v,i)=>v!==observed.values[i]))exact=false
   if(roll?.top.some((v,i)=>v&&!observed?.top[i]))top=false
  }
  return (exact?4:top?2:0)+Number(sameQuality)
 }
 return {score,knownQuality:targetQuality!=null,
  label:i=>prefix+labels[i]+(i>=2&&i%2===0?' · 品質未核同':'')}
}

// 本機保守門檻，並非官方行情規則或價格倍率。至少三位才用中位數找離群；
// 偶數取兩個中間價在對數尺度的中點，避免天價把參考中心向上拉。
function screen(offers){
 const group=summarize(offers)[0]
 const list=group.listings,n=list.length
 if(n<3)return {group,outliers:0,usable:false}
 const center=(Math.log(list[(n-1)>>1].price)+Math.log(list[n>>1].price))/2
 const kept=list.filter(r=>Math.abs(Math.log(r.price)-center)<=Math.log(4)+1e-12)
 // 兩群價格分離而無過半共識時不指定哪一側為異常，保留明細供手動核對。
 if(kept.length*2<=n)return {group,outliers:0,usable:false}
 const accepted=kept.length===n?group:summarize(kept)[0]
 return {group:accepted,outliers:n-kept.length,
  usable:kept.length>=3&&kept.at(-1).price<=kept[0].price*6}
}
function selectSample(offers){
 // 每位賣家先看最新時段。在這個時段內，同等可比性才取最低價。
 // 新單已足時不以舊單補精度，剔除離群後不足才逐段補樣。
 let result
 for(const percent of [100,95,90]){
  const available=offers.filter(r=>r.percent>=percent)
  if(!available.length)continue
  // 同擲值兼同品質最優先。缺完整擲值時，仍優先比對已核實的頂值與品質。
  for(const score of [5,3,4,2,1,0]){
   const rows=available.filter(r=>r.score>=score&&(score%2===0||r.score%2===1))
   if(score&&new Set(rows.map(r=>r.seller)).size<3)continue
   result={...screen(rows),score}
   break
  }
  // 若仍有至少三位新賣家但行情分裂，直接停估，避免舊單反過來壓過新單。
  if(result.group.listings.length>=3)break
 }
 return result
}
const unavailable=(reason,excluded=0)=>({price:null,low:null,high:null,count:0,fresh:0,middle:0,old:0,
 excluded,confidence:'不足',outliers:0,precision:'無可比樣本',reason:reason+' 可信度不足，無可比樣本。'})
export function saleQuote(s,batch,data,special,prices={}){
 return quote(s,batch,data,special,prices,false)
}
// 核心詞比價與自動估價分開。仍要求同底材、來源與側別，容許額外詞及更高階。
export function coreReference(s,batch,data,special,prices={}){
 if(!(s?.mods?.length>=2))return unavailable('請至少選兩條核心詞。')
 return quote(s,batch,data,special,prices,true)
}
function quote(s,batch,data,special,prices,partial){
 const error=issue(s)
 if(error)return unavailable(error)
 if(!Array.isArray(batch?.rows)||batch.error||batch.retry||batch.sample||batch.realm&&batch.realm!=='tw'||
  batch.game!=null&&batch.game!==2||s.league&&batch.league!==s.league)
  return unavailable('掛單批次、聯盟或市場無法確認，請重新查詢。')
 if(!Number.isSafeInteger(batch.time)||batch.time<0||!Number.isFinite(+new Date(batch.time)))
  return unavailable('批次時間不明，無法核對掛單時效。',batch.rows.length)
 const rates={}
 for(const name of ['神聖石','混沌石','機會石']){
  const rate=prices?.[name]??batch.prices?.[name]
  rates[name]=typeof rate==='number'?rate:rate?.price
 }
 const sellers=new Map(),precisionRule=precisionFor(s,partial)
 let noRate=0,excluded=0
 for(const r of batch.rows){
  const age=batch.time-listedTime(r?.indexed)
  if(!Number.isFinite(age)||age<0){excluded++;continue}
  const percent=age<=24*hour?100:age<72*hour?95:90
  if(!Number.isSafeInteger(r?.seller)||r.seller<0||r.units!==1||!positive(r.amount)||
    r.stock!=null&&!positive(r.stock)||!r.item)continue
  try{
   const peer=listingState(r.item,data,special,s.base)
   if(partial){
    if(peer.block||peer.unknown.length||peer.base!==s.base||peer.level<s.level||
     !s.mods.every(m=>peer.mods.some(n=>fits(n,m)&&domain(n)===domain(m)&&!!n.genesis===!!m.genesis)))continue
   }else if(!comparable(s,peer))continue
   const amount=scoutPrice(r,batch.book,rates)
   if(!positive(amount)){noRate++;continue}
   const offer={seller:r.seller,amount:amount*percent/100,currency:'exalted',units:1,
    percent,age,raw:amount,converted:r.currency!=='exalted',score:precisionRule.score(peer)}
   const prev=sellers.get(r.seller)
   if(!prev||prev[0].percent<percent)sellers.set(r.seller,[offer])
   else if(prev[0].percent===percent)prev.push(offer)
  }catch{
   // 不完整、受限制或底材無法唯一辨識的掛單，不能參與估價。
  }
 }
 // 沿用新單優先。每次納入整個時段，避免按回傳順序挑價。
 const chosen=selectSample([...sellers.values()].flat())
 const skipped=noRate?'另有 '+noRate+' 筆缺可靠匯率或不支援該幣別。':''
 if(!chosen)return unavailable('本批無符合時效且可核對的'+(partial?'核心詞掛單。':'同底、同階、同來源整件掛單。')+skipped,excluded)
 const {group,outliers,usable,score}=chosen
 const fresh=group.listings.filter(r=>r.percent===100).length
 const middle=group.listings.filter(r=>r.percent===95).length
 const count=group.listings.length,old=count-fresh-middle
 const converted=group.listings.some(r=>r.converted)
 const spread=group.listings.at(-1).price/group.min
 const precision=precisionRule.label(score)
 const confidence=!usable?'不足':count<4||spread>2.5||fresh*2<count?'低':
  !partial&&score>=4&&(!precisionRule.knownQuality||score===5)&&fresh>=6&&spread<=1.5&&!outliers?'高':'中'
 const reason=(count<3?'可比賣家不足 3 位，暫不估價。':!usable?'掛價分歧過大，暫不估價。':'採每位賣家最低掛價的中位數，非成交價。')+
  '原價 '+fresh+' 位、九五折 '+middle+' 位、九折 '+old+' 位。'+
  (partial?'可有更高階或其他詞，僅供參考。':'同底材、物等不低於實物，逐組核對階級和來源。')+
  (converted?'外幣依指定匯率或本批成交表折合 Ex。':'')+skipped+
  precision+'，可信度'+confidence+'。'+(outliers?'排除離群掛價 '+outliers+' 筆。':'')+
  (score<2?'缺少同值可比樣本，不加估頂值溢價。':'')+'未調整插槽價值。'
 return {price:usable?group.median:null,low:group.min,high:group.listings.at(-1).price,count,fresh,middle,old,excluded,reason,
  confidence,outliers,precision,
  samples:group.listings.map(({age,raw,price,percent})=>({age,raw,price,percent,fresh:percent===100}))}
}
