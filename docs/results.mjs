import {sellerBadge} from './sellers.mjs'
import {listingBooks} from './library.mjs'
import {listingGrade,rankNumbers} from './tiers.mjs'
import {locator} from './locator.mjs'
import {summarize,money} from './core.mjs'
import {filterListings} from './equipment.mjs'
import {formatQueryBody,publicLink} from './analysis.mjs'
import {$,amount,button,conditionText,error,go,gradeTag,native,node,record,send,store,showDialog,toast} from './ui.mjs'

const coin=(key,db)=>money[key]||db?.currencies.get(key)||key
const relativeTime=(t,now)=>{
  const n=Math.floor((now-Date.parse(t))/60000)
  if(!Number.isFinite(n))return ''
  return n<1?'剛上架':n<60?n+' 分前':n<1440?Math.floor(n/60)+' 小時前':Math.floor(n/1440)+' 天前'
}
export function groupsFor(res,query){
  const rows=filterListings(query,res.rows)
  return summarize(query.coins?rows.filter(r=>query.coins.includes(r.currency)):rows)
}
function scopeText(s){
  if(s.finder)return s.unique?'傳奇 · '+s.name+(s.base?' · '+s.base:''):s.base?'底材 · '+s.base:'同類 · '+s.name
  if(s.bulk)return '大宗 · '+s.name+' × '+s.stack
  if(s.candidate)return '未鑑定 · '+s.name
  if(s.unique&&!s.unid)return '傳奇 · '+s.name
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
  const summary=[scopeText(s),label('status'),label('currency'),s.bulk?'':label('listed')].filter(Boolean).join('　·　')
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
    this.cache=new Map()
    this.sequence=0
    this.grid=store('layout')==='grid'
    this.wait=null
    window.addEventListener('scroll',closePreview,true)
    window.addEventListener('blur',closePreview)
    window.addEventListener('resize',closePreview)
  }
  invalidate(){
    this.sequence++
    this.moreButton=null
    this.pending=null;this.res=null;this.query=null
    clearInterval(this.timer)
    this.timer=null
    closePreview()
    $('stamp').textContent=''
    error('')
    $('price').disabled=$('trade').disabled=!this.getState().sheet
    $('progress').hidden=true
  }
  idle(){
    this.invalidate()
    const {sheet,finding}=this.getState()
    if(finding){
      if(!sheet)return blank('想找哪一件裝備？','直接選部位，或輸入底材、傳奇名稱後從清單挑選。')
      blank(scopeText(sheet),native?'搜尋後可查看掛單、和現裝比較，或定位到交易站。':'帶著這些條件前往台服交易站。官網可能要求登入。')
      $('output').append(conditionSummary(sheet))
      return
    }
    if(!sheet)return blank('等候物品資料',native?'將游標移到物品上，按查價熱鍵。也可以在這裡貼上遊戲物品文字。':'遊戲裡按 Ctrl + C 複製物品，再貼到這裡。也可以選一個範例試試看。')
    const name='「'+(sheet.unique?sheet.name:sheet.base||sheet.name)+'」'
    if(!native)blank('已準備搜尋'+name,'按「前往台服查價」即可查看官方掛單。交易站可能要求登入。',true)
    else blank('已辨識'+name,sheet.rare?'請核對搜尋範圍與自動勾選的詞綴。':'確認聯盟和交易條件後，就能查詢台服掛單。')
    $('output').append(conditionSummary(sheet))
  }
  open(query){
    const url=publicLink(query)
    if(url.length>18500)throw Error('交易連結過長，請減少勾選條件後再試。')
    go(url)
  }
  search(query,{external=false,force=false}={}){
    error('')
    if(external||!native){this.open(query);return}
    if(this.pending?.active)return
    this.invalidate()
    this.query=query
    const {game,league,op,coins}=query
    const body=JSON.stringify(formatQueryBody(query))
    this.key=JSON.stringify([game,league,op,body,coins])
    this.chosen=''
    this.retries=0
    this.autoPages=0
    const saved=this.cache.get(this.key)
    if(!force && saved && Date.now()-saved.time<30000){this.render(saved,true);return}
    const {sheet}=this.getState()
    blank('正在查詢台服掛單…',league+' · '+(sheet.unique?sheet.name:sheet.base||sheet.name))
    if(innerWidth<=760)$('output').scrollIntoView({block:'start'})
    this.start({action:'price',game,league,op,body})
  }
  start(payload){
    if(this.pending?.active)return
    clearInterval(this.timer)
    this.pending={...payload,id:++this.sequence,active:true}
    $('price').disabled=true
    $('progress').hidden=true
    if(this.moreButton){this.moreButton.disabled=true;this.moreButton.textContent='載入中…'}
    const {active,...msg}=this.pending
    send(msg)
  }
  waitFor(seconds,auto=false){
    const id=this.sequence, payload=this.pending
    const end=Date.now()+seconds*1000
    const box=$('progress'),label=node('span')
    const stop=()=>{
      clearInterval(this.timer)
      this.invalidateWait()
      box.hidden=true
      if(!this.res)blank('已取消等待','需要時可以重新查詢。')
    }
    box.replaceChildren(label,button('取消',stop,'link'))
    box.hidden=false
    const tick=()=>{
      if(this.sequence!==id){clearInterval(this.timer);return}
      const left=Math.ceil((end-Date.now())/1000)
      label.textContent=(auto?'正在補足雙幣樣本，':'交易站查詢間隔，')+left+' 秒後繼續'
      if(left<=0){
        clearInterval(this.timer)
        this.pending=null
        this.start(payload)
      }
    }
    this.timer=setInterval(tick,250);tick()
  }
  invalidateWait(){
    this.sequence++
    this.pending=null
    $('price').disabled=false
    if(this.moreButton){this.moreButton.disabled=false;this.moreButton.textContent='載入更多'}
  }
  accept(msg){
    if(!this.pending||msg.id!==this.sequence||msg.id!==this.pending.id)return
    record('PoE '+this.query.game+' · '+(this.query.op==='exchange'?'交換':'裝備')+' · '+(msg.retry?'限流 '+msg.retry+' 秒':msg.error?'查詢失敗':'已讀 '+msg.sample+' 筆'))
    if(msg.retry>0&&msg.retry<=30&&this.retries<1){
      this.retries++
      this.waitFor(msg.retry);return
    }
    this.pending=null
    $('price').disabled=false
    if(msg.error){
      const text=msg.retry?'交易站有頻率限制，請等 '+msg.retry+' 秒再試。':msg.error
      if(this.res){
        if(this.moreButton){this.moreButton.disabled=false;this.moreButton.textContent='載入更多'}
        error(text)
      }else blank('暫時無法查價',text)
      return
    }
    msg.time=this.res?.time||Date.now()
    if(this.cache.size>=35)this.cache.delete(this.cache.keys().next().value)
    this.cache.set(this.key,msg)
    this.render(msg)
    const enough=groupsFor(msg,this.query).reduce((n,g)=>n+g.listings.length,0)>=5
    if(this.query.coins&&msg.ticket&&!enough&&this.autoPages<2){
      this.autoPages++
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
    $('detailBody').replaceChildren(...[where,sellerBadge(row),itemDetails(row.item),books,locate,action,follow].filter(Boolean))
    showDialog('detail');$('detail').scrollTop=0
  }
  render(res,cached=false){
    this.res=res
    const {sheet,db}=this.getState()
    const checked=filterListings(this.query,res.rows)
    const skipped=res.rows.length-checked.length
    const groups=summarize(this.query.coins?checked.filter(r=>this.query.coins.includes(r.currency)):checked)
    const out=$('output')
    this.moreButton=null
    $('progress').hidden=true
    const self=this
    const toolbar=node('div','','resultBar')
    const tabs=node('div','','tabs'),list=node('div'),bottom=node('div','','resultFoot')
    const switchLayout=button(this.grid?'列表':'方格',()=>{
      this.grid=!this.grid;store('layout',this.grid?'grid':'list');this.render(res,cached)
    },'chip')
    const refresh=button('重查',()=>this.search(this.query,{force:true}),'chip')
    if(groups.length){
      groups.forEach((g,i)=>{
        const label=coin(g.currency,db)+' · '+g.listings.length
        tabs.append(button(label,()=>{this.chosen=g.currency;pick(i)}))
      })
      toolbar.append(tabs,switchLayout,refresh)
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
      if(sheet.bulk&&$('currency').value!=='multi'&&$('currency').querySelector('option[value=multi]'))bottom.append(broaden('currency','multi','改用多幣比價'))
      else if(!sheet.bulk&&['securable','online'].includes(this.query.body.query.status.option))bottom.append(broaden(sheet.finder?'findStatus':'status','available','改為即時或在線'))
      else if(!sheet.bulk&&this.query.body.query.filters.trade_filters?.filters?.indexed)bottom.append(broaden(sheet.finder?'findListed':'listed','','取消時間限制'))
      bottom.append(refresh)
    }
    $('stamp').textContent=(cached?'快取 · ':'')+new Date(res.time).toLocaleTimeString('zh-TW',{hour12:false})
    if(res.ticket){
      this.moreButton=button('再看 '+Math.min(10,res.remaining)+' 筆',()=>{
        if(this.pending)return
        this.retries=0;this.autoPages=2
        this.start({action:'more',ticket:res.ticket})
      },'chip')
      bottom.append(node('span','已讀 '+res.sample+' / '+Math.min(res.total,100)+' 筆'),this.moreButton)
    }
    if(bottom.childElementCount)out.append(bottom)
    function pick(index){
      const {currency,min,median,listings}=groups[index],unit=coin(currency,db)
      for(const [i,tab] of [...tabs.children].entries())tab.setAttribute('aria-pressed',String(i===index))
      const metrics=node('div','','metrics')
      for(const [title,n] of [['樣本最低價',min],['樣本中位數',median]]){
        const m=node('div');m.append(node('span',title+' · '+unit),node('strong',amount(n)));metrics.append(m)
      }
      list.replaceChildren(metrics)
      if(sheet.bulk&&sheet.stack>1)list.append(node('div',sheet.stack+' 件按中位單價約 '+amount(sheet.stack*median)+' '+unit,'total'))
      const table=node('div','','list'+(self.grid?' grid':'')+(sheet.bulk?' bulk':''))
      for(const [i,r] of listings.entries()){
        const row=node(r.item?'button':'div','','row')
        const value=node('b',amount(r.price)+' ')
        value.append(node('span',unit,'unit'))
        row.append(node('span',String(i+1).padStart(2,'0')),value)
        const info=sheet.bulk?r.amount+' 換 '+r.units+' · 庫存 '+r.stock:[r.state,relativeTime(r.indexed,res.time)].filter(Boolean).join(' · ')
        const status=node('span',info,'offerState'),seller=sellerBadge(r)
        if(seller&&!r.item)status.append(seller)
        row.append(status)
        if(r.item){
          row.classList.add('withItem')
          const identity=node('span','','offerIdentity')
          const name=r.item.name||r.item.baseType
          identity.append(node('span',name,'offerTitle'))
          const meta=node('span','','offerMeta')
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
      list.append(table,node('div',report,'note'))
      if(listings.length<3)list.append(node('div','樣本不足 3 位賣家，請謹慎估價。','warning'))
      if(!sheet.bulk)list.append(node('div','點選掛單查看裝備與詞綴。定位會核對原掛單，交易請在官網確認。','note compact'))
    }
  }
}
