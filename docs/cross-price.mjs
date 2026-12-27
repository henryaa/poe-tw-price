import {english} from './locale.mjs'
import {international} from './realm.mjs'
import {$,button,node,send} from './ui.mjs'
import {money} from './core.mjs'
import {finderData} from './finder-ui.mjs'

// 不以選單索引配對，避免換季、自訂聯盟或專家模式誤查別服。
const shared=[['標準模式','Standard'],['專家模式','Hardcore']]
const pairs={
  1:[...shared,['巫影密會','Covens'],['巫影密會（專家）','Hardcore Covens'],
    ['巫影密會. 殘暴','Ruthless Covens'],['巫影密會. 殘暴（專家）','HC Ruthless Covens'],
    ['殘暴','Ruthless'],['殘暴（專家）','Hardcore Ruthless']],
  2:[...shared,['瓦爾克拉斯征服者','Conquerors of Wraeclast'],['專家模式 瓦爾克拉斯征服者','HC Conquerors of Wraeclast']]
}
export function otherLeague(game,league,fromIntl){
  if(game===1&&fromIntl)league=league.replace(/Coven$/,'Covens')
  const match=pairs[game]?.find(row=>row[Number(fromIntl)]===league)
  return match?.[fromIntl?0:1]
}
const dictionaries=new Map()
async function dictionary(market){
  const {game}=market
  if(dictionaries.has(game))return dictionaries.get(game)
  const ticket=Promise.all([finderData(),market.global||fetch(new URL('./data/poe'+game+'-en.json',import.meta.url)).then(r=>{
    if(!r.ok)throw Error()
    return r.json()
  })]).then(([data,lang])=>catalog(data[game],lang))
  dictionaries.set(game,ticket)
  try{return await ticket}catch(e){dictionaries.delete(game);throw e}
}
export function catalog(slots,{names,bases}){
  const rows=[]
  for(const [,,,gear] of slots)for(const [base,name,ref] of gear){
    if(!name||!ref)continue
    const options=names[base]?.filter(n=>bases[ref]?.includes(n))
    if(options?.length===1)rows.push({base,name,ref,enBase:options[0],single:bases[ref].length===1})
  }
  return rows
}
export function identify(rows,sheet,game,fromIntl){
  const ref=sheet.ref||sheet.item?.info?.refName
  const found=rows.filter(r=>(!ref||r.ref===ref)&&(sheet.name===r.name||sheet.name===r.ref)&&
    (!sheet.base||r.base===sheet.base||r.enBase===sheet.base))
  if(found.length!==1)return null
  const row=found[0]
  // 一代國際服彙整資料按名稱報價，不能用來區分同名多底材。
  if(!fromIntl&&game===1&&!row.single)return null
  return fromIntl?{name:row.name,basis:row.base}:{name:row.ref,basis:row.enBase}
}
const status={
  loading:['查詢中…','Checking…'],unsupported:['聯盟無對應','League unavailable'],
  ambiguous:['無法確認底材','No exact base match'],missing:['暫無報價','No quote'],
  wait:['請稍後再查','Rate limited'],offline:['暫時無法取得','Source unavailable'],
  expired:['報價已過期','Quote expired']
}
const enCoins={divine:'Divine',exalted:'Exalted',chaos:'Chaos',mirror:'Mirror',alch:'Alchemy',regal:'Regal',fusing:'Fusing',vaal:'Vaal'}
const number=n=>n.toLocaleString('en-US',n<1?{maximumSignificantDigits:4}:{maximumFractionDigits:2})
export class CrossPrice{
  constructor(getState){
    this.getState=getState
    // 換服會重新載入頁面，舊頁面的延遲回覆也要能被辨識。
    this.serial=crypto.getRandomValues(new Uint32Array(1))[0]%1000000000
  }
  clear(){
    this.serial++
    clearTimeout(this.timer)
    this.job=null
    $('crossPrice').hidden=true
    $('crossPrice').replaceChildren()
  }
  async start(query){
    this.clear()
    const {game,market,sheet,league}=this.getState()
    if(!sheet?.unique||!sheet.name||!sheet.base||sheet.unid||sheet.bulk||sheet.gem||query.parts||
      query.game!==game||league!==query.league||query.op!=='search'||(query.realm==='intl')!==international)return
    const id=this.serial
    const target=otherLeague(game,league,international)
    this.job={id,game,league,target,query,quote:{state:target?'loading':'unsupported'}}
    this.paint()
    if(!target)return
    try{
      const rows=await dictionary(market)
      if(id!==this.serial)return
      const item=identify(rows,sheet,game,international)
      if(!item)return this.accept({id,quote:{state:'ambiguous'}})
      this.timer=setTimeout(()=>this.accept({id,quote:{state:'offline'}}),40000)
      send({action:'crossPrice',id,game,league:target,fromIntl:international,...item})
    }catch{this.accept({id,quote:{state:'offline'}})}
  }
  accept({id,quote}){
    const job=this.job
    if(!job||job.id!==id||job.quote.state!=='loading')return
    const now=this.getState()
    if(now.game!==job.game||now.league!==job.league)return this.clear()
    clearTimeout(this.timer)
    if(quote?.state==='ok'){
      const age=Date.now()-quote.readAt
      if(!Number.isFinite(quote.amount)||quote.amount<=0||!quote.currency||!Number.isFinite(age)||age< -5000||age>120000)quote={state:'missing'}
      else this.timer=setTimeout(()=>{
        if(this.job===job){job.quote={state:'expired'};this.paint()}
      },Math.max(1,120000-age))
    }
    job.quote=quote||{state:'offline'}
    this.paint()
  }
  paint(){
    if(!this.job)return
    const {quote:q,game,target,query}=this.job
    const text=(zh,en)=>english?en:zh
    const host=$('crossPrice'),row=node('div')
    const title=international?text('台服最低掛價','TW · Lowest listing'):text('國際服最低參考價','Global · Estimated low')
    row.append(node('b',title))
    const details=[target]
    if(q.state==='ok'){
      const unit=(english?enCoins[q.currency]:money[q.currency])||this.getState().db?.currencies.get(q.currency)||q.currency
      const price=number(q.amount)+' '+unit
      if(q.divine>0&&q.amount>=q.divine){
        row.append(node('strong','≈ '+number(q.amount/q.divine)+' D'))
        details.unshift(number(q.amount)+' Ex')
      }else row.append(node('strong',price))
      const source=international?text('台服交易站','TW Trade'):game===2?'POE2 Scout':'poe.watch'
      const read=new Date(q.readAt).toLocaleTimeString('en-GB',{hour12:false})
      details.push(source,text('讀取 ','Read ')+read)
    }else row.append(node('span',(status[q.state]||status.offline)[Number(english)],'pending'))
    if(!['loading','ambiguous','unsupported'].includes(q.state))
      row.append(button(text('重查','Refresh'),()=>this.start(query),'link'))
    host.replaceChildren(row)
    if(target){
      const scope=text('同名同底材，不限詞綴與預算','Same unique and base, any rolls or budget')
      const note=international?text('依交易站價格排序','Trade price order'):text('換算樣本，非即時掛價','Converted sample, not live')
      host.append(node('small',details.join(' · ')),node('small',scope+' · '+note))
    }
    host.hidden=false
  }
}
