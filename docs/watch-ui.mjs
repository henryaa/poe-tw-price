import {international} from './realm.mjs'
import {english} from './locale.mjs'
import {sellerBadge} from './sellers.mjs'
import {$,amount,button,choices,conditionText,drop,go,labeled,native,node,readSetting,send,showDialog,store,toast} from './ui.mjs'
import {locator} from './locator.mjs'
import {listingRanges} from './equipment.mjs'
import {lockEditor} from './watch-lock-ui.mjs'
import {liveBatch,makeWatch,matchingOffers,needsWatchName,pushSample,repairWatchName,restoreWatch,snapshot,watchCoins,watchJob,watchTarget,watchUnit} from './watch.mjs'

const key='watches.v1'
const shortTime=t=>new Date(t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
const price=(n,coin)=>n==null?'無報價':amount(n)+' '+watchUnit(coin)
const statusLabel={online:'在線',securable:'即時／商人',available:'即時或在線',any:'含離線'}
function keptConditions(){
  const rows=Array.from(document.querySelectorAll('#mods .mod.selected'),conditionText)
  for(const input of document.querySelectorAll('#extra input,#extra select')){
    if(!input.value)continue
    rows.push(input.closest('label').firstChild.textContent+' '+(input.selectedOptions?.[0]?.textContent||input.value))
  }
  if($('fracture')?.value)rows.unshift($('fracture').selectedOptions[0].textContent)
  if($('priceRarity').value)rows.unshift($('priceRarity').selectedOptions[0].textContent)
  if($('listed').value)rows.push('上架 '+$('listed').selectedOptions[0].textContent)
  return rows
}
function tags(host,rows){
  if(rows.length){
    const list=node('div','','tagList')
    for(const line of rows)list.append(node('span',line))
    host.append(list)
  }else host.append(node('small','目前沒有額外勾選詞綴。'))
}
function scope(w){
  const q=w.body.query
  return ['PoE '+w.game,w.league,q.name,q.type||(q.name?'所有底材':w.category||'同類物品'),statusLabel[q.status.option]].filter(Boolean).join(' · ')
}

export class WatchPanel{
  constructor(state,query,results,picker,marketFor){
    this.picker=picker;this.marketFor=marketFor
    this.state=state;this.query=query;this.results=results
    this.host=$('watchHost')
    const stored=readSetting(key,[])
    this.rows=Array.isArray(stored)?stored.slice(0,40).flatMap(row=>{try{return [restoreWatch(row)]}catch{return []}}):[]
    this.rows=this.rows.filter(w=>(w.realm==='intl')===international)
    this.serial=-1000001
    this.pages=new Map();this.notices=new Map()
    this.sessions=new Map();this.live=new Map()
    this.queue=new Map();this.nextSync=0
    this.selected=null
    this.opened=new Set()
    this.offers=new Map();this.expanded=new Set()
    $('watchlist').onclick=()=>this.show()
    $('liveShow').onclick=()=>this.show()
    $('liveSelect').onchange=()=>{this.selected=$('liveSelect').value;this.renderLive()}
    $('follow').onclick=()=>this.start()
    $('watches').addEventListener('close',()=>{
      if($('toast').closest('#watches'))document.body.append($('toast'))
    })
    this.badge()
  }
  async repair(loadCatalog){
    if(!this.rows.some(needsWatchName))return
    try{
      const catalog=await loadCatalog()
      const rows=this.rows.map(w=>repairWatchName(w,catalog))
      if(rows.some((w,i)=>w!==this.rows[i])){
        if(!this.write(rows))this.rows=rows
        this.refreshView()
      }
    }catch{toast('暫時無法核對舊追價名稱，請確認搜尋條件。')}
  }
  badge(){
    const n=this.rows.length
    const alerts=[...this.notices.values()].filter(x=>x.unread).length
    $('watchCount').textContent=alerts?String(n)+' · '+alerts+' 新':String(n)
    $('watchlist').classList.toggle('hasAlert',!!alerts)
    $('watchCount').hidden=!n
    $('watchlist').setAttribute('aria-label','裝備追價，'+n+' 項'+(alerts?'，'+alerts+' 項新通知':''))
    $('watchlist').title=$('watchlist').getAttribute('aria-label')
  }
  write(rows){
    const encoded=JSON.stringify(rows)
    store(key,encoded)
    if(store(key)!==encoded){toast('追價清單儲存失敗，請檢查本機空間。');return false}
    this.rows=rows;this.badge();return true
  }
  fromRow(row,watch){
    if(watch)return button('從這筆掛單調整追價詞綴',()=>{
      const w=this.rows.find(r=>r.key===watch.key)
      if(!w)return
      $('detail').close()
      if(!$('watches').open)this.show()
      this.edit({...w,prior:w,query:{...w,op:'search'},item:row.item})
    },'secondary followRow')
    if(!row.item||this.results.query?.op!=='search')return null
    return button('追蹤這件裝備的行情',()=>{$('detail').close();this.start(row)},'secondary followRow')
  }
  start(row){
    try{
      const sheet=this.state().sheet
      const source=row||this.results.query?.trial?this.results.query:this.query()
      const exact=row&&source.parts?source.parts.find(p=>p.body.query.type===row.searchBase):source
      if(!exact)throw Error('查無該筆掛單的底材，請重新搜尋。')
      const query=watchTarget(exact,row?.item,sheet)
      const parts=row?null:source.parts
      const base=row?.item?.base||row?.item?.baseType
      const price=query.body.query.filters.trade_filters?.filters?.price
      const selected=sheet.finder?price?.option:$('currency').value
      const coin=watchCoins.includes(row?.currency)?row.currency:watchCoins.includes(selected)?selected:
        watchCoins.includes(this.results.chosen)?this.results.chosen:query.game===1?'chaos':'divine'
      const candidate=row?.item?.name||sheet.name||sheet.base
      const summary=source.trial?['試查 · '+source.trial.label]:sheet.finder?sheet.summary:keptConditions()
      const label=query.body.query.name||(row?candidate:parts?sheet.category:sheet.base||candidate)
      this.edit({query,parts,title:label,category:sheet.category,coin,limit:row?.price||(sheet.finder?price?.max:null)||'',summary,
        base:base||(!query.body.query.type?sheet.base:''),preferBase:!!row,item:row?.item})
    }catch(e){toast(e.message)}
  }
  async edit(seed){
    const request=this.editToken={}
    let market=this.state().market
    if(!market||market.game!==seed.query.game){
      try{market=await this.marketFor(seed.query.game)}
      catch{toast('無法載入此遊戲的詞綴資料。');return}
      if(this.editToken!==request||!$('watches').open)return
    }
    this.view='edit'
    const {query,prior}=seed
    const name=node('input');name.maxLength=64;name.id='watchName';name.value=seed.title.slice(0,64)
    const limit=node('input');limit.type='number';limit.inputMode='decimal';limit.min='0.000001';limit.max='1000000000';limit.step='any'
    limit.id='watchLimit';limit.placeholder='例如　5';limit.value=seed.limit
    const coin=drop('watchCoin',watchCoins.map(k=>[k,watchUnit(k)]),seed.coin)
    const group=node('div','','pair')
    group.append(labeled('最高單價',limit),labeled('指定通貨',coin))
    const label=node('div','','profileBlock')
    const parts=seed.parts
    label.append(node('strong',parts?'分開儲存 '+parts.length+' 張追價卡':scope({...query,category:seed.category})))
    if(parts)tags(label,parts.map(p=>p.body.query.type))
    const preview=rows=>{
      label.querySelector('.watchPreview')?.remove()
      const wrap=node('div','','watchPreview')
      tags(wrap,rows);label.append(wrap)
    }
    preview(seed.summary)
    const selectBase=!international&&!!seed.base&&!query.body.query.type
    const pick=drop('watchBase',[['','沿用目前同類條件'],[seed.base||'','限定底材 · '+seed.base]],seed.preferBase?seed.base:'')
    const warning=node('small','','bad')
    warning.setAttribute('role','alert')
    const locks=lockEditor(seed,market.db.trade,this.picker,warning,preview)
    const buttons=node('div','','flex watchSave')
    const save=()=>{
      try{
        const items=(parts||[query]).map(part=>{
          const base=part.body.query.type
          const title=parts?[name.value.trim(),base].filter(Boolean).join(' · '):name.value
          const locked=locks.apply(part)
          const item=makeWatch(locked.query,{title,category:seed.category,limit:limit.value,coin:coin.value,
            summary:locked.summary,unlocked:locked.unlocked,exactBase:selectBase?pick.value:'',prior})
          item.lockCount=locked.selected.length
          if(this.rows.some(r=>r.key!==item.key&&r.game===item.game&&r.league===item.league&&r.coin===item.coin&&r.limit===item.limit&&JSON.stringify(r.body)===JSON.stringify(item.body)))throw Error((parts?base+' · ':'')+'這組條件和預算已經在追價清單。')
          return item
        })
        const item=items[0]
        if(!prior&&this.rows.length+items.length>40)throw Error('最多保存 40 組條件，請先移除不用的項目。')
        const next=prior?this.rows.map(w=>w.key===item.key?item:w):[...items,...this.rows]
        if(!this.write(next))return
        if(prior)this.stop(item.key)
        this.show()
      }catch(e){warning.textContent=e.message;warning.scrollIntoView({block:'nearest'})}
    }
    buttons.append(button(prior?'儲存變更':'儲存追價',save,'primary'),button('返回清單',()=>this.show(),'secondary'))
    this.host.replaceChildren(node('h3',prior?'調整追價':'新增追價'),labeled(parts?'追價名稱（自動加上各底材）':'追價名稱（只改標題）',name),group)
    if(selectBase)this.host.append(labeled('搜尋範圍',pick))
    this.host.append(label,locks.section,
      node('small',prior?'變更詞綴條件或通貨會另計歷史。儲存後請重新啟動即時追價。':'先儲存，再從清單啟動即時搜尋。條件與價格歷史只留在此裝置。'),warning,buttons)
    if(listingRanges(query).length)buttons.before(node('small','官網即時提醒依交易站數值，可能含品質加成。Windows 行情會再核對裝備目前的面板。'))
    showDialog('watches');$('watches').scrollTop=0
  }
  show(){
    this.editToken=null
    this.view='list'
    this.render()
    showDialog('watches')
    $('watches').scrollTop=0
  }
  refreshView(){
    if(this.view==='list'&&$('watches').open)this.render()
    this.badge()
    this.renderLive()
  }
  note(k,text,unread=false){
    this.notices.set(k,{text,unread})
    this.refreshView()
  }
  cancelSync(k){
    this.queue.delete(k)
    if(this.job?.key===k&&this.job.mode==='sync')this.job=null
    this.schedule()
  }
  stop(k){
    if(this.job?.key===k)this.job=null
    this.cancelSync(k)
    this.sessions.delete(k)
    if(this.pages.has(k))send({action:'watchPage',key:k,mode:'stop'})
    this.pages.delete(k);this.notices.delete(k);this.live.delete(k)
    this.offers.delete(k);this.expanded.delete(k)
    this.badge();this.renderLive()
  }
  page(msg){
    const {key:k,state,session}=msg
    if(!this.sessions.has(k)||session!=null&&session!==this.sessions.get(k))return
    if(state==='view'){
      this.selected=k
      if(this.view==='list'&&$('watches').open)$('watches').close()
      this.notices.delete(k);this.refreshView()
      $('livePrices').open=true
      $('livePrices').scrollIntoView({block:'nearest'})
      return
    }
    if(state==='closed'||state==='full'){
      this.cancelSync(k)
      this.sessions.delete(k);this.pages.delete(k);this.live.delete(k)
      this.note(k,state==='closed'?'即時視窗已關閉。':'已開啟 6 個監看窗。請先關閉一個或使用一般瀏覽器。')
      return
    }
    if(['notification','sound','listings'].includes(state)){
      if(!['opening','livePage'].includes(this.pages.get(k)))return
      // 同一件物品可能同時觸發取件、聲音和通知。合併待辦，查詢中收到下一批也只補一次。
      if(!this.queue.has(k)){
        this.queue.set(k,{due:Date.now()+1200,retried:false})
        this.schedule()
        this.note(k,'收到官網訊號，等待同步。',true)
      }
      return
    }
    if(!['opening','livePage','error','site'].includes(state))return
    if(state==='site'||state==='error')this.cancelSync(k)
    this.pages.set(k,state)
    this.refreshView()
  }
  // 只有開啟中的追價窗送來新訊號才排程，沒有固定輪詢。各窗共用一筆請求與交易站冷卻時間。
  schedule(){
    clearTimeout(this.timer)
    if(this.job||!this.queue.size)return
    const [key,task]=[...this.queue].sort((a,b)=>a[1].due-b[1].due)[0]
    const delay=Math.max(0,task.due-Date.now(),this.nextSync-Date.now())
    this.timer=setTimeout(()=>{
      if(this.job||this.queue.get(key)!==task)return
      const w=this.rows.find(row=>row.key===key)
      if(!w||w.paused||!this.pages.has(key)){this.cancelSync(key);return}
      if(this.results.pending?.active){task.due=Date.now()+1500;this.schedule();return}
      this.queue.delete(key)
      this.request(w,'sync',task.retried)
    },delay)
  }
  request(w,mode,retried=false){
    if(w.paused)return
    if(this.pages.has(w.key)&&mode==='window'){
      send({action:'watchPage',key:w.key,mode:'show'})
      this.selected=w.key
      this.notices.delete(w.key);this.refreshView();return
    }
    const sync=mode==='sync'
    const query=watchJob(w,mode!=='sample')
    if(!native||international){
      if(query.url.length>18500){toast('查詢網址太長，請減少詞綴。');return}
      go(query.url)
      this.note(w.key,'已送出官網連結。請在交易站登入並啟動即時搜尋。')
      return
    }
    if(this.job){toast('上一筆追價查詢尚未完成。');return}
    if(sync){
      if(!this.sessions.has(w.key))return
      if(!this.live.get(w.key).priceOnly)query.body.sort={indexed:'desc'}
    }
    const id=--this.serial
    this.job={key:w.key,id,mode,query,retried}
    this.nextSync=Math.max(this.nextSync,Date.now()+3000)
    this.note(w.key,sync?'正在同步新掛單…':'正在查詢台服…',sync)
    send({action:'price',id,game:w.game,op:'search',league:w.league,body:JSON.stringify(query.body)})
  }
  accept(msg){
    const job=this.job
    if(!job||msg.id!==job.id)return
    this.job=null
    try{this.receive(job,msg)}finally{this.schedule()}
  }
  receive(job,msg){
    const w=this.rows.find(w=>w.key===job.key)
    const sync=job.mode==='sync',launch=job.mode==='window'
    if(!w||w.paused||sync&&!this.sessions.has(w.key))return
    const k=w.key
    if(msg.error){
      if(sync&&msg.sortRejected&&job.query.body.sort.indexed&&!this.live.get(k).priceOnly){
        // 開啟時同一條件已成功。若市集不支援時間排序，退回原來的低價排序，不放寬過濾條件。
        this.live.get(k).priceOnly=true
        this.queue.set(k,{due:this.nextSync,retried:job.retried})
        this.note(k,'交易站未接受最新掛單排序，改為同步低價掛單。',true)
        return
      }
      if(msg.retry>0){
        this.nextSync=Math.max(this.nextSync,Date.now()+msg.retry*1000+300)
        if(sync&&!job.retried&&msg.retry<=120){
          this.queue.set(k,{due:this.nextSync,retried:true})
          this.note(k,'市集要求等待，'+msg.retry+' 秒後重試。已保留掛單。',true)
          return
        }
      }
      const controls=msg.retry?'請等 '+msg.retry+' 秒再試。':msg.error
      if(sync)this.live.get(k).warning='同步未完成，保留上次掛單。'+controls
      this.note(k,controls+' 上次紀錄已保留。',sync);return
    }
    const capped=job.mode!=='sample',now=Date.now()
    const batch=launch||sync?liveBatch(w,msg,sync?this.live.get(k):null,now):null
    if(batch){
      batch.priceOnly=sync&&!!this.live.get(k)?.priceOnly
      this.live.set(k,batch)
      if(launch){this.selected=k;this.expanded.add(k);$('livePrices').open=true}
    }
    const rows=batch?.rows||msg.rows||[]
    const offers=batch?.offers||matchingOffers(w,rows,capped)?.listings.filter(r=>r.item)||[]
    this.offers.set(k,offers)
    const shot=snapshot(w,rows,now,capped)
    const updated={...w}
    const change=pushSample(updated,shot)
    const saved=this.write(this.rows.map(r=>r.key===k?updated:r))
    const fresh=offers.filter(r=>r.change==='新增').length
    const lower=offers.filter(r=>r.change==='降價').length
    let tip=sync?(fresh||lower?'新增 '+fresh+' 件，降價 '+lower+' 件。':'已同步掛單。'):change.label
    if(change.delta!=null&&change.delta!==0)tip+='　較上次 '+(change.delta>0?'+':'')+price(change.delta,w.coin)
    if(!saved)tip+='　本次未儲存。'
    const summary=offers.length?'預算內 '+offers.length+' 位賣家 · 最低 '+price(offers[0].price,w.coin)+' · '+shortTime(now):
      '目前沒有符合預算及條件的掛單 · '+shortTime(now)
    if(sync)send({action:'watchPage',mode:'summary',key:k,session:this.sessions.get(k),summary})
    if(launch||job.mode==='browser'){
      if(msg.live){
        if(launch){
          this.pages.set(k,'opening');this.sessions.set(k,job.id)
          this.note(k,tip,change.met||change.delta<0)
          send({action:'watchPage',mode:'open',key:k,session:job.id,title:w.title,url:msg.live,summary})
          return
        }
        go(msg.live);tip+='　請在瀏覽器確認是否已啟動。'
      }else tip+='　沒有取得即時連結，請用官網搜尋。'
    }
    this.note(k,tip,sync||change.met||change.delta<0)
  }
  offerRow(row,w){
    const line=node('div','','offerRow')
    const show=button('',()=>this.results.showItem(row,w),'watchItem')
    const name=row.item.name,base=row.item.base||row.item.baseType
    const title=[name,base!==name&&base,+row.item.ilvl?'物等 '+row.item.ilvl:''].filter(Boolean)
    const label=node('span',title.join(' · '))
    if(row.change)label.prepend(node('em',row.change,'watchChange'+(row.change==='降價'?' reduced':'')))
    const seller=sellerBadge(row)
    if(seller)label.append(seller)
    show.append(label,node('b',price(row.price,w.coin),row.price<=w.limit?'good':''))
    line.append(show)
    const buy=locator(row.locate,true)
    if(buy)line.append(buy)
    return line
  }
  renderLive(){
    const host=$('livePrices')
    if(!native)return
    const active=this.rows.filter(w=>!w.paused&&this.live.has(w.key))
    const w=active.find(r=>r.key===this.selected)||active[0]
    const list=$('liveRows')
    host.hidden=!w
    if(!w){
      list.replaceChildren();this.shown=null;this.selected=null
      $('liveSelect').replaceChildren()
      return
    }
    this.selected=w.key
    const batch=this.live.get(w.key),offers=batch.offers
    const options=active.map(r=>[r.key,(this.notices.get(r.key)?.unread?'● ':'')+r.title+' · '+price(r.limit,r.coin)])
    const select=$('liveSelect')
    if(select!==document.activeElement||select.value!==w.key||select.options.length!==active.length)choices(select,options,w.key)
    select.hidden=active.length<2
    $('liveBrief').textContent=w.title+'　'+(offers.length?'最低 '+price(offers[0].price,w.coin):'預算內 0 件')
    $('liveScope').textContent=scope(w)+' · ≤ '+price(w.limit,w.coin)
    const state=this.pages.get(w.key),pending=this.queue.has(w.key)||this.job?.key===w.key&&this.job.mode==='sync'
    const info=!state?'尚未連線':state==='error'||state==='site'?'已暫停同步，請回到原追價頁':
      pending?'待同步':batch.warning||(state==='opening'?'正在開啟官網':batch.priceOnly?'僅同步低價頁':'等待官網新掛單')
    $('liveStatus').textContent=shortTime(batch.at)+' · '+offers.length+' 位賣家 · 單價由低至高 · '+info
    if(this.shown===batch)return
    const position=this.shownKey===w.key?list.scrollTop:0
    this.shown=batch;this.shownKey=w.key
    const children=offers.map(row=>this.offerRow(row,w))
    if(!children.length)children.push(node('small','目前沒有符合預算及條件的掛單。'))
    list.replaceChildren(...children)
    list.scrollTop=position
  }
  render(){
    const y=$('watches').scrollTop
    const info=node('div','','watchIntro')
    info.append(node('strong','已存 '+this.rows.length+' 組　·　單價到達預算即符合'),
      node('small',international?'國際服追價卡只保存查詢條件與預算。請在官方網站登入並啟動即時搜尋，價格和通知顯示在官網。':native?'開啟後先列出預算內的掛單。請在星衡監看窗登入、啟用線上搜尋並保持開啟。收到新掛單訊號後，主畫面和這裡會同步依單價排序。一般瀏覽器分頁不會回傳訊號。':'在台服官網登入後，請按該頁的即時搜尋並保留分頁。網頁版僅保存條件，由官方頁面顯示即時價格。'))
    const tools=node('div','','flex')
    if(this.state().sheet&&!this.state().sheet.bulk)tools.append(button('＋ 追蹤目前裝備',()=>this.start(),'chip'))
    if(this.rows.length)tools.append(button('暫停全部',()=>{
      if(!this.write(this.rows.map(w=>({...w,paused:true}))))return
      for(const w of this.rows)this.stop(w.key)
      this.render()
    },'link'))
    info.append(tools)
    this.host.replaceChildren(info)
    if(!this.rows.length)this.host.append(node('p','尚無追價項目。先貼上要買的裝備，勾選重視的詞綴，再按掛單旁的「＋ 追價」。'))
    for(const w of this.rows)this.host.append(this.tile(w))
    if(this.rows.length)this.host.append(node('small','暫停、調整或移除會關閉星衡的監看窗。自行開啟的一般瀏覽器分頁請另外關閉。最近 32 次查價留在本機，不保存賣家資料。'))
    $('watches').scrollTop=y
  }
  tile(w){
    const box=node('article','','watchCard')
    box.dataset.key=w.key
    const title=node('div','','gearActions')
    const watchName=node('strong',w.title)
    watchName.translate=false
    title.append(watchName,node('strong','≤ '+price(w.limit,w.coin),'watchPrice'))
    const head=node('small',scope(w))
    box.append(title,head)
    if(w.lockCount)box.append(node('small','鎖定詞綴 · '+w.lockCount+' 條','watchLockBadge'))
    const page=this.pages.get(w.key),pending=this.job?.key===w.key
    const latest=w.history[0],notice=this.notices.get(w.key)
    if(w.paused)box.append(node('div','已暫停','wait'))
    else if(page){
      const states={opening:'正在開啟官網…',livePage:'請保留官網即時搜尋視窗，新掛單會同步到主畫面',site:'已開啟官網，請核對登入狀態',error:'官網頁面需要確認，請使用一般瀏覽器'}
      box.append(node('div',states[page]||'請查看官網即時頁。','wait'))
    }
    if(latest){
      const stat=node('div','','watchSnapshot')
      stat.append(node('span',shortTime(latest.at)+(latest.ceiling==null?' · 行情':' · 預算內')),
        node('strong',latest.min==null?'查無符合掛單':'最低 '+price(latest.min,w.coin),latest.min!=null&&latest.min<=w.limit?'good':''),
        node('small',latest.count?'中位 '+price(latest.median,w.coin)+' · '+latest.count+' 位賣家':''))
      box.append(stat)
    }
    if(notice?.text){
      const note=node('div',notice.text,notice.unread?'good watchTip':'watchTip')
      if(notice.unread)note.append(button('已讀',()=>{notice.unread=false;this.refreshView()},'link'))
      box.append(note)
    }
    const actions=node('div','','flex')
    const add=(label,fn,type='chip',disable=false)=>{
      const b=button(label,fn,type);b.disabled=disable;actions.append(b)
    }
    if(!w.paused){
      if(native&&!international){
        add(page?'查看即時窗':'開啟即時追價',()=>this.request(w,'window'),'primary',!!pending)
        add('查目前行情',()=>this.request(w,'sample'),'chip',!!pending)
        add('一般瀏覽器',()=>this.request(w,'browser'),'chip',!!pending)
      }else add('前往官網啟用即時搜尋',()=>this.request(w,'browser'),'primary')
    }
    add(w.paused?'恢復':'暫停',()=>{
      if(!this.write(this.rows.map(r=>r.key===w.key?{...r,paused:!r.paused}:r)))return
      this.stop(w.key);this.render()
    })
    add('調整',()=>this.edit({...w,prior:w,query:{...w,op:'search'}}),'link')
    add('移除',()=>{
      actions.replaceChildren(button('確定移除',()=>{
        if(!this.write(this.rows.filter(r=>r.key!==w.key)))return
        this.stop(w.key);this.render()
      },'chip bad'),button('取消',()=>this.render(),'link'))
    },'link')
    box.append(actions)
    const offers=this.offers.get(w.key)
    if(!w.paused&&offers?.length){
      const group=node('details','','watchHistory watchOffers')
      group.open=this.expanded.has(w.key)
      group.ontoggle=()=>{if(group.isConnected){if(group.open)this.expanded.add(w.key);else this.expanded.delete(w.key)}}
      const met=offers.filter(row=>row.price<=w.limit).length
      group.append(node('summary','查看掛單與定位購買 · '+offers.length+' 件，預算內 '+met+' 件'))
      for(const row of offers)group.append(this.offerRow(row,w))
      box.append(group)
    }
    else if(!w.paused&&this.live.has(w.key))box.append(node('small','目前沒有符合預算及條件的掛單。'))
    const extra=node('details','','watchHistory')
    extra.open=this.opened.has(w.key)
    extra.ontoggle=()=>{if(!extra.isConnected)return;if(extra.open)this.opened.add(w.key);else this.opened.delete(w.key)}
    extra.append(node('summary','條件與歷史 · '+w.history.length+' 筆'))
    if(!w.summary.length&&w.lockCount!==0)extra.append(node('small',english?'Open Edit to review the saved filters.':'請開啟「調整」核對原查詢條件。'))
    else tags(extra,w.summary)
    if(!w.paused&&native&&!international)extra.append(button('開啟官網搜尋 ↗',()=>{
      const link=watchJob(w).url
      if(link.length>18500)toast('查詢網址太長，請減少詞綴。')
      else go(link)
    },'link'))
    for(const p of w.history){
      const line=node('div','','watchSnapshot')
      line.append(node('small',shortTime(p.at)),node('span',(p.baseOnly?'舊底材 · ':'')+(p.ceiling==null?'行情':'上限 '+p.ceiling)),node('span',p.min==null?'查無掛單':price(p.min,w.coin)+' · '+p.count+' 位'))
      extra.append(line)
    }
    box.append(extra)
    return box
  }
}
