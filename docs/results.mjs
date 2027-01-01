import {trendView} from './market-ui.mjs'
import {Appraisal} from './appraisal-ui.mjs'
import {relaxations} from './appraisal.mjs'
import {scaleMark,acceptRates,requestScale} from './value-ui.mjs'
import {stoneResult,offerPrecision} from './precision-ui.mjs'
import {validPage} from './precision.mjs'
import {international} from './realm.mjs'
import {waitSeconds,formatWait} from './trade-pace.mjs'
import {CrossPrice} from './cross-price.mjs'
import {sellerBadge} from './sellers.mjs'
import {exchangeBook,exchangeLabel,exchangeNote,exchangeQuote,exchangeSource} from './exchange.mjs'
import {listingBooks} from './library.mjs'
import {listingGrade,rankNumbers} from './tiers.mjs'
import {locator} from './locator.mjs'
import {summarize,money} from './core.mjs'
import {filterListings} from './equipment.mjs'
import {formatQueryBody,publicLink} from './analysis.mjs'
import {$,amount,button,conditionText,error,go,gradeTag,native,node,record,send,store,showDialog,toast} from './ui.mjs'

const coin=(key,db)=>money[key]||db?.currencies.get(key)||key
const fresh=r=>r&&Date.now()>=r.time&&Date.now()-r.time<30000
// Windows 的普通分頁不會延長兩分鐘有效期。以首批送出時間保守估計，各底材獨立計時。
const liveTicket=r=>r?.ticket&&Number.isFinite(r.ticketAt)&&Date.now()>=r.ticketAt&&Date.now()-r.ticketAt<120000
function cooldown(msg,op){
  const text=String(msg.error||'')
  const code=Number(msg.status||msg.code||text.match(/\b(?:HTTP\s*)?([45]\d\d)\b/i)?.[1])
  if((code&&code!==429)||msg.sortRejected)return 0
  const limited=code===429
  if(!limited&&(!Number.isFinite(msg.retry)||msg.retry<=0||
    text&&!/間隔|等候|等待|稍候|限流|頻率限制|冷卻|rate limit|cooldown/i.test(text)))return 0
  const seconds=Number.isFinite(msg.retry)&&msg.retry>0&&msg.retry<=2147483647?Math.ceil(msg.retry):0
  return Math.max(seconds,waitSeconds(op))||(limited?60:0)
}
const relativeTime=(t,now)=>{
  const n=Math.floor((now-Date.parse(t))/60000)
  if(!Number.isFinite(n))return ''
  return n<1?'剛上架':n<60?n+' 分前':n<1440?Math.floor(n/60)+' 小時前':Math.floor(n/1440)+' 天前'
}
export function groupsFor(res,query){
  const rows=filterListings(query,res.rows)
  return summarize(query.coins?rows.filter(r=>query.coins.includes(r.currency)):rows)
}
// 查詢各自有獨立的賣家序號與累計分頁。以這次執行的匿名賣家代號跨底材去重。
export function combinedBases(parts,pages){
  const rows=[]
  let total=0,sample=0,remaining=0,next
  for(const [i,page] of pages.entries()){
    const base=parts[i].body.query.type
    total+=page.total;sample+=page.sample;remaining+=page.remaining||0
    if(page.ticket&&(!next||next.sample>page.sample))next=page
    for(const row of page.rows){
      if(row.item?.base&&row.item.base!==base)continue
      rows.push({...row,searchBase:base,seller:row.watchSeller||(row.seller==null?null:i+':'+row.seller)})
    }
  }
  return {rows,total,sample,remaining,ticket:next?.ticket||'',pages}
}
function scopeText(s){
  if(s.searchSlot&&!s.unique)return s.multi?s.targetTitle:s.searchBase?'底材 · '+s.searchBase:'同類 · '+s.searchSlot
  if(s.multi)return '多選底材 · '+s.name
  if(s.finder)return s.unique?'傳奇 · '+s.name+(s.base?' · '+s.base:''):s.base?'底材 · '+s.base:'同類 · '+s.name
  if(s.bulk)return '大宗 · '+s.name+' × '+s.stack
  if(s.candidate)return '未鑑定 · '+s.name
  if(s.unique&&!s.unid)return '傳奇 · '+s.name+(s.base?'':' · 所有底材')
  if(s.preset?.filters.searchRelaxed&&!s.preset.filters.searchRelaxed.disabled)return '同類 · '+s.category
  return (s.rare?'底材 · ':'')+(s.base||s.name)
}
function conditionSummary(s){
  const panel=node('div','','filterSummary')
  if(s.finder){
    panel.append(node('strong',s.info))
    const keys=node('div','','tagList')
    for(const text of s.summary)keys.append(node('span',text))
    if(keys.childElementCount)panel.append(keys)
    return panel
  }
  const rows=[...document.querySelectorAll('#mods .mod.selected')]
  const label=id=>$(id).selectedOptions[0]?.textContent?.replace('預設 · ','')
  const summary=[scopeText(s),$('priceRarity').value&&label('priceRarity'),$('fracture')?.value&&label('fracture'),label('status'),label('currency'),s.bulk?'':label('listed')].filter(Boolean).join('　·　')
  panel.append(node('strong',summary))
  if(rows.length){
    const keys=node('div','','tagList')
    for(const row of rows.slice(0,5)){
      const title=row.classList.contains('customMod')?conditionText(row):row.querySelector('label span').textContent
      keys.append(node('span',title))
    }
    if(rows.length>5)keys.append(node('span','另 '+(rows.length-5)+' 條'))
    panel.append(node('small','已選的物品屬性，查價時套用設定的上下限。'),keys)
  }
  return panel
}
export function blank(title,detail,offer=false){
  $('stamp').textContent=''
  const el=node('div','','empty'),img=node('img')
  img.src='compass.svg';img.alt='';img.width=318;img.height=186
  el.append(img,node('strong',title),node('p',detail))
  if(offer&&!native){const a=node('a','下載免安裝版，直接看掛單 ↗');a.href=$('download').href;el.append(a)}
  $('output').replaceChildren(el)
}
function itemDetails(item){
  const el=node('div','','itemDetails')
  el.dataset.rarity=({Unique:'傳奇',Rare:'稀有',Magic:'魔法',Normal:'普通'})[item.rarity]||item.rarity||''
  el.append(node('strong',item.name||item.baseType))
  if(item.name)el.append(node('div',item.baseType,'gearBase'))
  const general=[Number(item.ilvl)>0?'物等 '+item.ilvl:'',item.sockets?'插槽 '+item.sockets:'',...(item.flags||[])].filter(Boolean)
  if(general.length)el.append(node('div',general.join(' · '),'detailFlags'))
  if(item.properties?.length){
    const props=node('div','','detailProps')
    for(const t of item.properties)props.append(node('span',t))
    el.append(props)
  }
  if(item.required?.length)el.append(node('div','需求　'+item.required.join(' · '),'detailFlags'))
  const mods=node('div','','detailMods')
  for(const mod of item.mods||[]){
    const line=node('div')
    const rank=listingGrade(mod,item.rarity)
    if(rank)line.append(gradeTag(rank))
    line.append(document.createTextNode(mod.text))
    mods.append(line)
  }
  if(mods.childElementCount)el.append(mods)
  return el
}
function preview(item,anchor){
  if(innerWidth<850 || matchMedia('(hover:none)').matches || $('detail').open)return
  const panel=$('peek')
  panel.replaceChildren(itemDetails(item));panel.hidden=false
  const rect=anchor.getBoundingClientRect()
  panel.classList.toggle('atBottom',rect.y>innerHeight*.58)
}
export function closePreview(){$('peek').hidden=true}

export class Results {
  constructor(getState){
    this.getState=getState
    this.audit=new Appraisal(this)
    this.cross=new CrossPrice(getState)
    this.cache=new Map()
    this.sequence=0
    this.grid=store('layout')==='grid'
    this.wait=null
    window.addEventListener('scroll',closePreview,true)
    window.addEventListener('blur',closePreview)
    window.addEventListener('resize',closePreview)
  }
  invalidate(){
    this.audit.close()
    $('trialBanner').hidden=true
    $('trialBanner').replaceChildren()
    this.sequence++
    this.moreButton=null
    this.currencyJob=null
    $('exchangeValue').hidden=true;$('exchangeValue').replaceChildren()
    this.caps=new Map();this.pageNotes=new Map();this.fill=null
    this.pending=null;this.res=null;this.query=null;this.basePages=null
    clearInterval(this.timer)
    this.timer=null;this.wait=null;this.fallback=null
    closePreview()
    $('stamp').textContent=''
    error('')
    $('price').disabled=$('trade').disabled=!this.getState().sheet
    $('progress').hidden=true
  }
  idle(){
    this.cross.clear()
    this.invalidate()
    const {sheet,finding}=this.getState()
    if(finding){
      if(!sheet){
        blank('想找哪一件裝備？','直接選部位，或輸入底材、傳奇名稱後從清單挑選。')
        if(native&&this.getState().game===2){
          const hints=node('div','','startHints')
          for(const [label,keys] of [['貼上物品或截圖','Ctrl + V'],['遊戲中框選傳奇','Ctrl + Shift + U']]){
            const line=node('div')
            line.append(node('span',label),node('kbd',keys))
            hints.append(line)
          }
          $('output').append(hints)
        }
        return
      }
      blank(scopeText(sheet),international?'已套用國際服條件，按下方按鈕前往官方交易站。':native?'搜尋後可查看掛單、和現裝比較，或定位到交易站。':'帶著這些條件前往台服交易站。官網可能要求登入。')
      $('output').append(conditionSummary(sheet))
      this.webAudit(sheet)
      return
    }
    if(!sheet)return blank('等候物品資料',native?'將游標移到物品上，按查價熱鍵。也可以在這裡貼上遊戲物品文字。':'遊戲裡按 Ctrl + C 複製物品，再貼到這裡。也可以選一個範例試試看。')
    const name='「'+(sheet.unique?sheet.name:sheet.base||sheet.name)+'」'
    if(international)blank('已準備搜尋'+name,'國際服 · '+this.getState().league+'　｜　請在官方交易站查看掛單。')
    else if(!native)blank('已準備搜尋'+name,'按「前往台服查價」即可查看官方掛單。交易站可能要求登入。',true)
    else blank('已辨識'+name,sheet.rare?'請核對搜尋範圍與自動勾選的詞綴。':'確認聯盟和交易條件後，就能查詢台服掛單。')
    $('output').append(conditionSummary(sheet))
    this.webAudit(sheet)
  }
  webAudit(sheet){
    if(native||international||sheet.game!==2||sheet.bulk||sheet.multi||!document.querySelector('#mods .mod.selected,#findRows .mod.selected'))return
    $('output').append(button('鑑金 · 分組比價',()=>{
      try{this.audit.show(this.currentQuery())}catch(e){error(e.message)}
    },'chip'))
  }
  open(query){
    if(query.parts){
      $('baseUrls').replaceChildren(...query.parts.map(part=>{
        const label=part.body.query.type
        const b=button(label+' ↗',()=>{
          try{this.open(part);b.textContent=label+' ✓'}catch(e){toast(e.message)}
        })
        return b
      }))
      showDialog('baseLinks')
      return
    }
    const url=publicLink(query)
    if(url.length>18500)throw Error('交易連結過長，請減少勾選條件後再試。')
    go(url)
  }
  search(query,{external=false,force=false}={}){
    error('')
    if((query.realm==='intl')!==international)throw Error('交易伺服器不符，請重新選擇。')
    if(international||external||!native){
      this.open(query)
      if(native)this.cross.start(query)
      return
    }
    const {game,league,op,coins}=query
    const body=JSON.stringify(formatQueryBody(query))
    const key=JSON.stringify([game,league,op,body,coins,query.parts?.map(formatQueryBody),!!query.finder])
    if(this.pending&&this.key===key)return
    this.invalidate()
    if(query.stoneMode!=null){
      const count=document.querySelector('#precisionBox [aria-pressed=true] .stoneCount')
      if(count)count.textContent='—'
    }
    this.cross.start(query)
    this.query=query
    if(query.trial){
      const banner=$('trialBanner')
      banner.hidden=false
      banner.append(node('span','試查 · '+query.trial.label+'（原條件保留）'),
        button('回原查詢',()=>this.search(query.trial.original),'chip'))
    }
    this.key=key
    const saved=this.cache.get(key)
    if(fresh(saved))this.fallback=saved
    else this.cache.delete(key)
    if(game===2&&op==='exchange'&&query.body.query.want?.length===1){
      const id=this.sequence
      this.currencyJob={id,tag:query.body.query.want[0],league}
      const last=this.lastExchange
      if(!force&&this.fallback&&fresh(last)&&last.tag===this.currencyJob.tag&&last.msg.league===league)
        this.exchangeValue({...last.msg,id},true)
      else send({action:'exchangeValue',id,game,league,includeChance:this.currencyJob.tag==='chance',currencyTag:this.currencyJob.tag})
    }
    this.chosen=''
    this.retries=0
    this.autoPages=0
    if(!force&&this.fallback){this.render(saved,true);return}
    const {sheet}=this.getState()
    blank('正在查詢台服掛單…',league+' · '+(sheet.unique?sheet.name:sheet.base||sheet.name))
    if(innerWidth<=810)$(sheet.unique&&!$('crossPrice').hidden?'crossPrice':'output').scrollIntoView({block:'start'})
    if(query.parts)this.basePages=[]
    this.start({action:'price',game,league,op,body,...(query.parts?{multiBase:true}:{})})
  }
  exchangeValue(msg,cached=false){
    if(!cached&&this.query?.game===2&&msg.league===this.query.league&&msg.league===this.getState().league&&
        (msg.id===this.sequence||msg.id===this.currencyJob?.id))acceptRates(msg)
    const job=this.currencyJob
    if(!job||job.id!==msg.id||job.league!==msg.league||job.league!==this.getState().league)return
    const book=exchangeBook(msg),deal=exchangeQuote(book,job.tag)
    const panel=$('exchangeValue')
    if(!deal)return
    const sheet=this.getState().sheet
    if(!sheet?.bulk||sheet.tag!==job.tag)return
    if(!cached)this.lastExchange={tag:job.tag,msg,time:Date.now()}
    const count=sheet.stack||1
    const summary=node('div')
    summary.append(node('strong','通貨交換 · 1 '+sheet.base+' ≈ '+exchangeLabel(deal)))
    if(count>1)summary.append(node('span',count+' 件 ≈ '+exchangeLabel(deal,count)))
    summary.append(button('台服來源 ↗',()=>go(exchangeSource(deal)),'link'))
    panel.replaceChildren(summary,node('small',exchangeNote(deal)+' · 成交參考'))
    const chart=trendView(book,deal)
    if(chart)panel.append(chart)
    panel.hidden=false
  }
  // 查詢站的一批是 10 個掛單 ID。使用者要的是目前幣別再多 10 位符合條件的賣家。
  // 原結果是累積清單，最後一批沒顯示完的部分留給下一次，不再要求交易站重送。
  shown(group){
    return group?Math.min(group.listings.length,this.caps.get(group.currency)?.limit??Infinity):0
  }
  pageRows(group){
    if(!group)return []
    const cap=this.caps.get(group.currency)
    if(!cap||group.listings.length<=cap.limit)return group.listings
    // 交易站偶爾在下一批補回較便宜的掛單，仍須保留前一頁已經看過的賣家。
    let left=cap.limit-group.listings.filter(r=>cap.previous.has(r.seller)).length
    return group.listings.filter(r=>{
      if(cap.previous.has(r.seller))return true
      if(left<=0)return false
      left--
      return true
    })
  }
  more(group){
    if(this.pending||this.fill||!this.res)return
    const previous=new Set(this.pageRows(group).map(r=>r.seller))
    this.fill={currency:group?.currency||'',before:this.shown(group),previous,sample:this.res.sample,added:0,
      scroll:$('output').querySelector('.list')?.scrollTop||0}
    this.retries=0;this.autoPages=2
    this.advance(this.res,true)
  }
  fillText(){
    const f=this.fill
    const unit=f.currency?coin(f.currency,this.getState().db):'符合條件'
    return unit+' · 新增 '+f.added+' / 10 筆'
  }
  stopFill(reason){
    const f=this.fill
    if(!f)return
    clearInterval(this.timer);this.timer=null;this.wait=null
    this.pageNotes.set(f.currency,this.fillText()+(reason?' · '+reason:''))
    this.fill=null;this.pending=null
    $('progress').hidden=true
    $('price').disabled=false
    this.render(this.res)
  }
  advance(res,initial=false){
    const f=this.fill,groups=groupsFor(res,this.query)
    if(!f.currency&&groups.length)f.currency=groups[0].currency
    if(f.currency){
      this.chosen=f.currency
      this.caps.set(f.currency,{limit:f.before+10,previous:f.previous})
      this.pageNotes.delete(f.currency)
    }
    const group=groups.find(g=>g.currency===f.currency)
    f.added=Math.max(0,this.shown(group)-f.before)
    const stalled=!initial&&res.sample<=f.sample
    f.sample=res.sample
    this.res=res
    if(f.added>=10||f.stopping||!res.ticket||stalled||res.sample>=100*(res.pages?.length||1)){
      const reason=f.added>=10?'':f.stopping?'已停止續讀':stalled?'未取得下一批':
        res.total>res.sample?'已讀完交易站這次提供的 '+res.sample+' 筆':'已讀完全部掛單'
      this.stopFill(reason)
      return
    }
    const task={action:'more',ticket:res.ticket}
    this.pending={...task,active:true,id:this.sequence}
    this.render(res)
    $('price').disabled=true
    if(initial){
      this.pending=null
      this.start(task)
    }else this.waitFor(1+this.getState().prefs.buffer)
  }
  fillProgress(){
    const box=$('progress')
    const stop=button('停止續讀',()=>{
      if(!this.fill)return
      this.fill.stopping=true
      stop.disabled=true;stop.textContent='這批讀完即停'
    },'link')
    box.replaceChildren(node('span',this.fillText()+'　正在讀取掛單…'),stop)
    box.hidden=false
  }
  start(payload){
    if(this.pending?.active)return
    clearInterval(this.timer)
    this.timer=null;this.wait=null
    this.pending={...payload,id:++this.sequence,active:true}
    $('price').disabled=true
    $('progress').hidden=true
    if(!this.res&&fresh(this.fallback))this.render(this.fallback,true)
    if(payload.ticket&&this.expiredPage(payload.ticket))return
    if(waitSeconds(this.query.op)>0){this.waitFor(0);return}
    if(payload.action==='price')this.sentAt=Date.now()
    if(this.moreButton){this.moreButton.disabled=true;this.moreButton.textContent='載入中…'}
    if(this.fill)this.fillProgress()
    else if(this.basePages){
      const i=this.basePages.length
      $('progress').replaceChildren(node('span',this.baseStatus(i)),button('停止查詢',()=>this.stopBases('已停止查詢'),'link'))
      $('progress').hidden=false
    }
    const {active,...msg}=this.pending
    send(msg)
  }
  expiredPage(ticket){
    const page=this.res?.pages?.find(p=>p.ticket===ticket)||this.res
    if(page?.ticket===ticket&&liveTicket(page))return false
    const reason='這次查詢已逾時，請重新查價。'
    this.invalidateWait()
    $('progress').hidden=true
    if(this.res){
      this.res.ticket=''
      if(this.res.pages)for(const part of this.res.pages)if(!liveTicket(part))part.ticket=''
      if(this.fill)this.stopFill(reason)
      else this.render(this.res,true)
    }
    error(reason)
    return true
  }
  baseStatus(i){
    const parts=this.query.parts
    return '底材 '+(i+1)+' / '+parts.length+' · '+parts[i].body.query.type
  }
  stopBases(reason){
    const pages=this.basePages
    if(!pages)return
    this.basePages=null
    clearInterval(this.timer)
    this.invalidateWait()
    $('progress').hidden=true
    const text=reason+'。已完成 '+pages.length+' / '+this.query.parts.length+' 種底材，請重查以取得完整結果。'
    if(pages.length){
      this.render({...combinedBases(this.query.parts,pages),time:Date.now(),partial:text})
      error(text)
    }else if(this.res)error(text)
    else blank('未完成查詢',text)
  }
  waitFor(seconds,auto=false){
    const id=this.sequence, payload=this.pending
    this.wait=payload
    const end=Date.now()+seconds*1000
    const box=$('progress'),label=node('span')
    const stop=()=>{
      if(this.sequence!==id||this.wait!==payload)return
      if(this.basePages){this.stopBases('已停止查詢');return}
      if(this.fill){this.stopFill('已停止續讀');return}
      clearInterval(this.timer)
      this.invalidateWait()
      box.hidden=true
      if(!this.res)blank('已取消等待','需要時可以重新查詢。')
    }
    box.replaceChildren(label,button(this.fill?'停止續讀':'取消',stop,'link'))
    box.hidden=false
    let shown
    const tick=()=>{
      if(this.sequence!==id||this.wait!==payload)return
      if(!this.current()){this.idle();return}
      if(payload.ticket&&this.expiredPage(payload.ticket))return
      const left=Math.max(Math.ceil((end-Date.now())/1000),waitSeconds(this.query.op))
      if(left<=0){
        clearInterval(this.timer)
        this.pending=null
        this.start(payload)
      }else if(left!==shown){
        shown=left
        label.textContent=(this.basePages?this.baseStatus(this.basePages.length)+'　':this.fill?this.fillText()+'　':auto?'正在補足雙幣樣本，':'交易站查詢間隔，')+formatWait(left)
      }
    }
    clearInterval(this.timer)
    this.timer=setInterval(tick,250);tick()
  }
  current(){
    const {game,league,sheet}=this.getState()
    return !!sheet&&game===this.query.game&&league===this.query.league
  }
  invalidateWait(){
    clearInterval(this.timer);this.timer=null;this.wait=null
    this.sequence++
    this.pending=null
    $('price').disabled=false
    if(this.moreButton){this.moreButton.disabled=false;this.moreButton.textContent='載入更多'}
  }
  accept(msg){
    if(!this.pending||this.wait||msg.id!==this.sequence||msg.id!==this.pending.id)return
    if(!this.current()){this.idle();return}
    record('PoE '+this.query.game+' · '+(this.query.op==='exchange'?'交換':'裝備')+' · '+(msg.retry?'限流 '+msg.retry+' 秒':msg.error?'查詢失敗':'已讀 '+msg.sample+' 筆'))
    const delay=cooldown(msg,this.query.op)
    const limited=String(msg.error||'').includes('429')||msg.status===429
    if(delay&&!this.fill?.stopping&&this.retries<1){
      this.retries++
      if(limited&&!this.res&&!fresh(this.fallback)&&!this.basePages)blank('HTTP 429',msg.error||'交易站有頻率限制。')
      this.waitFor(delay);return
    }
    const ticket=this.pending.ticket
    this.pending=null
    $('price').disabled=false
    if(this.query.stoneMode!=null&&!msg.error&&(msg.retry||!validPage(msg)))msg={...msg,error:'交易站回應解析失敗，請稍後再試。'}
    if(msg.error||delay){
      const text=delay?(limited?'HTTP 429 · ':'')+'交易站有頻率限制，請等 '+delay+' 秒再試。':msg.error
      if(this.basePages){this.stopBases(this.baseStatus(this.basePages.length)+' · '+text);return}
      if(this.fill){this.stopFill(this.fill.stopping?'已停止續讀':text);return}
      if(this.res){
        if(this.moreButton){this.moreButton.disabled=false;this.moreButton.textContent='載入更多'}
        error(text)
      }else blank('暫時無法查價',text)
      return
    }
    if(msg.ticket)msg.ticketAt=ticket?(this.res?.pages?.find(p=>p.ticket===ticket)||this.res)?.ticketAt:this.sentAt
    if(this.basePages){
      const {parts,game,league,op}=this.query
      const pages=this.basePages
      pages.push(msg)
      if(pages.length<parts.length){
        this.retries=0
        const body=JSON.stringify(formatQueryBody(parts[pages.length]))
        this.pending={id:this.sequence,action:'price',game,league,op,body,multiBase:true,active:true}
        $('price').disabled=true
        this.waitFor(2+this.getState().prefs.buffer)
        return
      }
      this.basePages=null
      msg=combinedBases(parts,pages)
    }else if(ticket&&this.res?.pages){
      const pages=this.res.pages.map(page=>page.ticket===ticket?msg:page)
      msg={...combinedBases(this.query.parts,pages),partial:this.res.partial}
    }
    msg.time=ticket?this.res.time:Date.now()
    this.fallback=null
    if(this.cache.size>=35&&!this.cache.has(this.key))this.cache.delete(this.cache.keys().next().value)
    if(!msg.partial)this.cache.set(this.key,msg)
    if(this.fill){this.retries=0;this.advance(msg);return}
    if(this.render(msg))return
    const enough=groupsFor(msg,this.query).reduce((n,g)=>n+g.listings.length,0)>=5
    if(this.query.coins&&msg.ticket&&!enough&&this.autoPages<2){
      this.autoPages++
      this.retries=0
      this.pending={id:this.sequence,action:'more',ticket:msg.ticket,active:true}
      $('price').disabled=true
      if(this.moreButton)this.moreButton.disabled=true
      this.waitFor(2+this.getState().prefs.buffer,true)
    }
  }
  showItem(row,watch=null){
    closePreview()
    $('detailPrice').textContent=amount(row.price)+' '+coin(row.currency,this.getState().db)
    const locate=locator(row.locate)
    const action=this.gear?.listing(row.item,$('detailPrice').textContent,row.locate,watch)
    const follow=watch?null:this.watch?.fromRow(row)
    const where=watch?node('small','PoE '+watch.game+' · '+watch.league+' · '+watch.title,'watchedScope'):null
    const books=listingBooks(row.item,watch?.game||this.query?.game)
    const trial=!watch&&this.forgeButton?.(row,this.query)
    $('detailBody').replaceChildren(...[where,sellerBadge(row),itemDetails(row.item),books,locate,action,trial,follow].filter(Boolean))
    showDialog('detail');$('detail').scrollTop=0
  }
  render(res,cached=false){
    if(stoneResult(this.getState().sheet,this.query,res))return true
    this.res=res
    if(res.partial)error(res.partial)
    const {sheet,db}=this.getState()
    const checked=filterListings(this.query,res.rows)
    const skipped=res.rows.length-checked.length
    const groups=summarize(this.query.coins?checked.filter(r=>this.query.coins.includes(r.currency)):checked)
    const out=$('output')
    this.moreButton=null
    if(!this.pending)$('progress').hidden=true
    const self=this
    const toolbar=node('div','','resultBar')
    const tabs=node('div','','tabs'),list=node('div'),bottom=node('div','','resultFoot')
    const switchLayout=button(this.grid?'列表':'方格',()=>{
      this.grid=!this.grid;store('layout',this.grid?'grid':'list');this.render(res,cached)
    },'chip')
    const refresh=button('重查',()=>this.search(this.query,{force:true}),'chip')
    refresh.disabled=!!this.fill
    if(groups.length){
      groups.forEach((g,i)=>{
        const visible=this.shown(g)
        const label=coin(g.currency,db)+' · '+visible+(visible<g.listings.length?'/'+g.listings.length:'')
        const tab=button(label,()=>pick(i))
        tab.disabled=!!this.fill&&g.currency!==this.fill.currency
        tabs.append(tab)
      })
      tabs.classList.add('priceTabs')
      const eligible=!this.query.parts&&this.query.game===2&&this.query.op==='search'&&
        this.query.body.query.stats?.some(g=>!g.disabled&&g.filters.some(f=>!f.disabled))
      toolbar.append(tabs)
      if(eligible){
        const audit=button('鑑金',()=>this.audit.show(this.query,this.chosen),'chip auditOpen')
        audit.title='依序移除詞綴，比較同一通貨的掛單中位價'
        audit.disabled=!!this.fill
        toolbar.append(audit)
      }
      toolbar.append(switchLayout,refresh)
      out.replaceChildren(node('div',scopeText(sheet)+'　·　'+this.query.league,'scopeResult'),toolbar,list)
      pick(Math.max(0,groups.findIndex(g=>g.currency===this.chosen)))
    }else if(this.query.coins&&res.total){
      blank('此批沒有指定通貨的掛單',res.ticket?'已查看前 '+res.sample+' 筆，可繼續載入或改為所有通貨。':'已讀取可用樣本，請改用單幣直接搜尋。')
    }else{
      if(skipped)blank('這批沒有符合面板數值的裝備','交易站篩選值可能和目前裝備不同。已略過 '+skipped+' 筆不符或無法核對的掛單。'+(res.ticket?'可繼續載入下一批。':''))
      else blank(res.total?'沒有可比較的標價':'沒有符合條件的掛單',sheet.bulk?'試試其他支付通貨或包含離線賣家。大宗掛單和遊戲內市集不同。':'可放寬篩選條件、改為即時或在線，或確認所選的版本與聯盟。')
      const broaden=(id,value,label)=>button(label,()=>{
        $(id).value=value;$(id).dispatchEvent(new Event('change'))
        toast('已更改條件，確認後再按查價。')
      },'chip')
      if(!sheet.bulk&&res.total===0&&this.query.game===2){
        const original=this.query.trial?.original||this.query
        for(const {label,trial} of relaxations(this.query)){
          const description=this.query.trial?this.query.trial.label+'、'+label:label
          bottom.append(button('試查 · '+label,()=>this.search({...trial,trial:{original,label:description}}),'chip trialAction'))
        }
      }else if(sheet.bulk&&$('currency').value!=='multi'&&$('currency').querySelector('option[value=multi]'))bottom.append(broaden('currency','multi','改用多幣比價'))
      else if(!sheet.bulk&&['securable','online'].includes(this.query.body.query.status.option))bottom.append(broaden(sheet.finder?'findStatus':'status','available','改為即時或在線'))
      else if(!sheet.bulk&&this.query.body.query.filters.trade_filters?.filters?.indexed)bottom.append(broaden(sheet.finder?'findListed':'listed','','取消時間限制'))
      bottom.append(refresh)
    }
    $('stamp').textContent=(cached?'快取 · ':'')+new Date(res.time).toLocaleTimeString('zh-TW',{hour12:false})
    if(!groups.length)pageFooter(null)
    function pageFooter(group){
      const currency=group?.currency||''
      const extra=(group?.listings.length||0)-self.shown(group)
      const note=self.pageNotes.get(currency)
      if(group)bottom.replaceChildren()
      self.moreButton=null
      const meta=node('div','','pageSummary')
      if(note)meta.append(node('strong',note,'pageNote'))
      if(note||res.ticket||extra>0)bottom.append(meta)
      if(res.ticket||extra>0){
        self.moreButton=button(self.fill?'補足中…':'再看 10 筆',()=>self.more(group),'chip')
        self.moreButton.disabled=!!self.pending||!!self.fill
        self.moreButton.title='依目前通貨和條件補足 10 位賣家，同一賣家只算一次。'
        const raw=res.sample+(res.remaining??Math.max(0,Math.min(res.total,100)-res.sample))
        meta.append(node('span','已讀 '+res.sample+' / '+raw+' 筆掛單'+(extra?' · 已備妥 '+extra+' 筆':'')))
        bottom.append(self.moreButton)
      }
      if(bottom.childElementCount)out.append(bottom)
      else bottom.remove()
    }
    function pick(index){
      const group=groups[index]
      const {currency,min,median,listings}=group,unit=coin(currency,db)
      self.chosen=currency
      if(self.query.game===2&&!self.currencyJob)requestScale(self.sequence,self.query.league,currency)
      const visible=self.shown(group)
      for(const [i,tab] of [...tabs.children].entries())tab.setAttribute('aria-pressed',String(i===index))
      const metrics=node('div','','metrics')
      for(const [title,n] of [['樣本最低價',min],['樣本中位數',median]]){
        const m=node('div');m.append(node('span',title+' · '+unit),node('strong',amount(n)));metrics.append(m)
        if(self.query.game===2)scaleMark(m,n,currency,self.query.league)
      }
      list.replaceChildren(metrics)
      if(sheet.bulk&&sheet.stack>1)list.append(node('div',sheet.stack+' 件按中位單價約 '+amount(sheet.stack*median)+' '+unit,'total'))
      const table=node('div','','list'+(self.grid?' grid':'')+(sheet.bulk?' bulk':''))
      const cap=self.caps.get(currency)
      for(const [i,r] of self.pageRows(group).entries()){
        const row=node(r.item?'button':'div','','row')
        if(cap&&!cap.previous.has(r.seller)){
          row.classList.add('newOffer')
          row.title='本次新增'
        }
        const value=node('b',amount(r.price)+' ')
        value.append(node('span',unit,'unit'))
        if(self.query.game===2)scaleMark(value,r.price,currency,self.query.league)
        row.append(node('span',String(i+1).padStart(2,'0')),value)
        const info=sheet.bulk?r.amount+' 換 '+r.units+' · 庫存 '+r.stock:[r.state,relativeTime(r.indexed,res.time)].filter(Boolean).join(' · ')
        const status=node('span',info,'offerState'),seller=sellerBadge(r)
        if(seller&&!r.item)status.append(seller)
        row.append(status)
        if(r.item){
          row.classList.add('withItem')
          const identity=node('span','','offerIdentity')
          const name=r.searchBase?[r.item.name,r.searchBase].filter(Boolean).join(' · '):r.item.name||r.item.baseType
          identity.append(node('span',name,'offerTitle'))
          if(sheet.waystone||sheet.tablet)identity.append(offerPrecision(sheet,r.item,r.price,unit,amount))
          const meta=node('span','','offerMeta')
          const base=r.item.base||r.item.baseType
          if(sheet.unique&&!sheet.base&&base)meta.append(node('span',base,'offerBase'))
          if(+r.item.ilvl)meta.append(node('span','物等 '+r.item.ilvl))
          const ranks=rankNumbers((r.item.mods||[]).map(m=>listingGrade(m,r.item.rarity)))
          for(const n of ranks)meta.append(gradeTag(n))
          if(meta.childElementCount)identity.append(meta)
          if(seller){seller.id='offerSeller'+i;identity.append(seller);row.setAttribute('aria-describedby',seller.id)}
          row.append(identity)
          row.setAttribute('aria-label','查看 '+(r.item.name||r.item.baseType)+'，'+amount(r.price)+' '+unit)
          row.onmouseenter=()=>preview(r.item,row)
          row.onmouseleave=closePreview
          row.onblur=closePreview
          row.onclick=()=>self.showItem(r)
        }
        const buy=r.item&&locator(r.locate,true)
        if(buy){
          const group=node('div','','offerRow')
          buy.querySelector('button').setAttribute('aria-label','定位購買 '+(r.item.name||r.item.baseType)+'，'+amount(r.price)+' '+unit)
          group.append(row,buy);table.append(group)
        }else table.append(row)
      }
      const report=skipped?'官網共 '+res.total+' 筆。已讀 '+res.sample+' 筆，略過 '+skipped+' 筆面板不符或無法核對的掛單。符合條件的 '+listings.length+' 位賣家以'+unit+'標價。':
        '共 '+res.total+' 筆。前 '+res.sample+' 筆中有 '+listings.length+' 位賣家以'+unit+'標價，每人取最低單價。'
      const shown=visible<listings.length?' 已顯示 '+visible+' 筆。':''
      list.append(table,node('div',report+shown,'note'))
      pageFooter(group)
      if(self.fill)table.scrollTop=self.fill.scroll
      else if(cap){
        const added=table.querySelector('.newOffer')
        if(added){
          if(getComputedStyle(table).overflowY==='visible')added.scrollIntoView({block:'nearest'})
          else table.scrollTop=Math.round(added.getBoundingClientRect().top-table.getBoundingClientRect().top)
        }
      }
      if(listings.length<3)list.append(node('div','樣本不足 3 位賣家，請謹慎估價。','warning'))
      if(!sheet.bulk)list.append(node('div','點選掛單查看裝備與詞綴。定位會核對原掛單，交易請在官網確認。','note compact'))
    }
  }
}
