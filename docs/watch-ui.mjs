import {sellerBadge} from './sellers.mjs'
import {$,amount,button,conditionText,drop,go,labeled,native,node,readSetting,send,showDialog,store,toast} from './ui.mjs'
import {locator} from './locator.mjs'
import {listingRanges} from './equipment.mjs'
import {makeWatch,matchingOffers,pushSample,restoreWatch,snapshot,watchCoins,watchJob,watchUnit} from './watch.mjs'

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
  return ['PoE '+w.game,w.league,q.name,q.type||w.category||'同類物品',statusLabel[q.status.option]].filter(Boolean).join(' · ')
}

export class WatchPanel{
  constructor(state,query,results){
    this.state=state;this.query=query;this.results=results
    this.host=$('watchHost')
    const stored=readSetting(key,[])
    this.rows=Array.isArray(stored)?stored.slice(0,40).flatMap(row=>{try{return [restoreWatch(row)]}catch{return []}}):[]
    this.serial=-1000001
    this.pages=new Map();this.notices=new Map()
    this.opened=new Set()
    this.offers=new Map();this.expanded=new Set()
    $('watchlist').onclick=()=>this.show()
    $('follow').onclick=()=>this.start()
    $('watches').addEventListener('close',()=>{
      if($('toast').closest('#watches'))document.body.append($('toast'))
    })
    this.badge()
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
  fromRow(row){
    if(!row.item||this.results.query?.op!=='search')return null
    return button('追蹤這件裝備的行情',()=>{$('detail').close();this.start(row)},'secondary followRow')
  }
  start(row){
    try{
      const query=this.query()
      const sheet=this.state().sheet
      const base=row?.item?.base||row?.item?.baseType
      const price=query.body.query.filters.trade_filters?.filters?.price
      const selected=sheet.finder?price?.option:$('currency').value
      const coin=watchCoins.includes(row?.currency)?row.currency:watchCoins.includes(selected)?selected:
        watchCoins.includes(this.results.chosen)?this.results.chosen:query.game===1?'chaos':'divine'
      const candidate=row?.item?.name||sheet.name||sheet.base
      const summary=sheet.finder?sheet.summary:keptConditions()
      const label=sheet.unique?sheet.name:row?candidate:sheet.base||candidate
      this.edit({query,title:label,category:sheet.category,coin,limit:row?.price||(sheet.finder?price?.max:null)||'',summary,
        base:base||(!query.body.query.type?sheet.base:''),preferBase:!!row})
    }catch(e){toast(e.message)}
  }
  edit(seed){
    this.view='edit'
    const {query,prior}=seed
    const name=node('input');name.maxLength=64;name.id='watchName';name.value=seed.title.slice(0,64)
    const limit=node('input');limit.type='number';limit.inputMode='decimal';limit.min='0.000001';limit.max='1000000000';limit.step='any'
    limit.id='watchLimit';limit.placeholder='例如　5';limit.value=seed.limit
    const coin=drop('watchCoin',watchCoins.map(k=>[k,watchUnit(k)]),seed.coin)
    const group=node('div','','pair')
    group.append(labeled('最高單價',limit),labeled('指定通貨',coin))
    const label=node('div','','profileBlock')
    label.append(node('strong',scope({...query,category:seed.category})))
    tags(label,seed.summary)
    const selectBase=!!seed.base&&!query.body.query.type
    const pick=drop('watchBase',[['','沿用目前同類條件'],[seed.base||'','限定底材 · '+seed.base]],seed.preferBase?seed.base:'')
    const warning=node('small','','bad')
    const buttons=node('div','','flex')
    const save=()=>{
      try{
        const item=makeWatch(query,{title:name.value,category:seed.category,limit:limit.value,coin:coin.value,
          summary:seed.summary,exactBase:selectBase?pick.value:'',prior})
        if(!prior&&this.rows.length>=40)throw Error('最多保存 40 組條件，請先移除不用的項目。')
        if(this.rows.some(r=>r.key!==item.key&&r.game===item.game&&r.league===item.league&&r.coin===item.coin&&r.limit===item.limit&&JSON.stringify(r.body)===JSON.stringify(item.body)))throw Error('這組條件和預算已經在追價清單。')
        const next=prior?this.rows.map(w=>w.key===item.key?item:w):[item,...this.rows]
        if(!this.write(next))return
        if(prior)this.stop(item.key)
        this.show()
      }catch(e){warning.textContent=e.message}
    }
    buttons.append(button(prior?'儲存變更':'儲存追價',save,'primary'),button('返回清單',()=>this.show(),'secondary'))
    this.host.replaceChildren(node('h3',prior?'調整追價':'新增追價'),labeled('追價名稱',name),group)
    if(selectBase)this.host.append(labeled('搜尋範圍',pick))
    this.host.append(label,node('small','沿用查價頁已勾選的條件，固定單一通貨。稀有物品依條件追蹤，不綁定單一賣家。'),
      node('small',prior?'調整後請重新啟動官網即時搜尋。更換通貨會另計紀錄。':'先儲存，再從清單啟動即時搜尋。條件與價格歷史只留在此裝置。'),warning,buttons)
    if(listingRanges(query).length)buttons.before(node('small','官網即時提醒依交易站數值，可能含品質加成。Windows 行情會再核對裝備目前的面板。'))
    showDialog('watches');$('watches').scrollTop=0
  }
  show(){
    this.view='list'
    this.render()
    showDialog('watches')
    $('watches').scrollTop=0
  }
  refreshView(){
    if(this.view==='list'&&$('watches').open)this.render()
    this.badge()
  }
  note(k,text,unread=false){
    this.notices.set(k,{text,unread})
    this.refreshView()
  }
  stop(k){
    if(this.job?.key===k)this.job=null
    if(this.pages.has(k))send({action:'watchPage',key:k,mode:'stop'})
    this.pages.delete(k);this.notices.delete(k)
    this.offers.delete(k);this.expanded.delete(k)
    this.badge()
  }
  page(msg){
    const {key:k,state}=msg
    if(!this.rows.some(w=>w.key===k))return
    if(state==='closed'){
      this.pages.delete(k)
      this.note(k,'即時視窗已關閉。');return
    }
    if(state==='full'){this.note(k,'已開啟 6 個監看窗。請先關閉一個或使用一般瀏覽器。');return}
    this.pages.set(k,state)
    if(state==='notification'||state==='sound'){
      this.note(k,'官網即時頁有'+(state==='sound'?'提示音':'通知')+'　'+shortTime(Date.now())+'。請查看該頁確認。',true)
    }else this.refreshView()
  }
  request(w,mode){
    if(w.paused)return
    if(this.pages.has(w.key)&&mode==='window'){
      send({action:'watchPage',key:w.key,mode:'show'})
      this.notices.delete(w.key);this.refreshView();return
    }
    const capped=mode!=='sample'
    const query=watchJob(w,capped)
    if(!native){
      if(query.url.length>18500){toast('查詢網址太長，請減少詞綴。');return}
      go(query.url)
      this.note(w.key,'已送出官網連結。請在交易站登入並啟動即時搜尋。')
      return
    }
    if(this.job){toast('上一筆追價查詢尚未完成。');return}
    const id=--this.serial
    this.job={key:w.key,id,mode,query}
    this.note(w.key,'正在查詢台服…')
    send({action:'price',id,game:w.game,op:'search',league:w.league,body:JSON.stringify(query.body)})
  }
  accept(msg){
    const job=this.job
    if(!job||msg.id!==job.id)return
    this.job=null
    const w=this.rows.find(w=>w.key===job.key)
    if(!w||w.paused)return
    if(msg.error){
      const controls=msg.retry?'請等 '+msg.retry+' 秒再試。':msg.error
      this.note(w.key,controls+' 上次紀錄已保留。');return
    }
    const offers=matchingOffers(w,msg.rows||[],job.mode!=='sample')?.listings.filter(r=>r.item)||[]
    this.offers.set(w.key,offers)
    const shot=snapshot(w,msg.rows||[],Date.now(),job.mode!=='sample')
    const updated={...w}
    const change=pushSample(updated,shot)
    const saved=this.write(this.rows.map(r=>r.key===w.key?updated:r))
    let tip=change.label+(change.delta!=null&&change.delta!==0?'　較上次 '+(change.delta>0?'+':'')+price(change.delta,w.coin):'')
    if(!saved)tip+='　本次未儲存。'
    if(job.mode==='window'||job.mode==='browser'){
      if(msg.live){
        if(job.mode==='window')send({action:'watchPage',mode:'open',key:w.key,title:w.title,url:msg.live})
        else{go(msg.live);tip+='　請在瀏覽器確認是否已啟動。'}
      }else tip+='　沒有取得即時連結，請用官網搜尋。'
    }
    this.note(w.key,tip,change.met||change.delta<0)
  }
  render(){
    const y=$('watches').scrollTop
    const info=node('div','','watchIntro')
    info.append(node('strong','已存 '+this.rows.length+' 組　·　單價到達預算即符合'),
      node('small',native?'即時追價由台服官網接收新掛單。請在每個監看窗完成登入、確認即時搜尋已啟用並保留視窗。清單數值只在按下查價或啟動時更新。':'在台服官網登入後，請按該頁的即時搜尋並保留分頁。網頁版僅保存條件，由官方頁面顯示即時價格。'))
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
    title.append(node('strong',w.title),node('strong','≤ '+price(w.limit,w.coin),'watchPrice'))
    const head=node('small',scope(w))
    box.append(title,head)
    const page=this.pages.get(w.key),pending=this.job?.key===w.key
    const latest=w.history[0],notice=this.notices.get(w.key)
    if(w.paused)box.append(node('div','已暫停','wait'))
    else if(page){
      const states={opening:'正在開啟官網…',livePage:'已開啟即時連結，請在官網確認啟用',site:'已開啟官網，請核對登入狀態',error:'官網頁面需要確認，請使用一般瀏覽器'}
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
      if(native){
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
      for(const row of offers){
        const line=node('div','','offerRow')
        const show=button('',()=>this.results.showItem(row,w),'watchItem')
        const title=[row.item.name||row.item.baseType,+row.item.ilvl?'物等 '+row.item.ilvl:''].filter(Boolean)
        show.append(node('span',title.join(' · ')),node('b',price(row.price,w.coin),row.price<=w.limit?'good':''))
        const seller=sellerBadge(row)
        if(seller)show.firstChild.append(seller)
        line.append(show)
        const buy=locator(row.locate,true)
        if(buy)line.append(buy)
        group.append(line)
      }
      box.append(group)
    }
    const extra=node('details','','watchHistory')
    extra.open=this.opened.has(w.key)
    extra.ontoggle=()=>{if(!extra.isConnected)return;if(extra.open)this.opened.add(w.key);else this.opened.delete(w.key)}
    extra.append(node('summary','條件與歷史 · '+w.history.length+' 筆'))
    tags(extra,w.summary)
    if(!w.paused&&native)extra.append(button('開啟官網搜尋 ↗',()=>{
      const link=watchJob(w).url
      if(link.length>18500)toast('查詢網址太長，請減少詞綴。')
      else go(link)
    },'link'))
    for(const p of w.history){
      const line=node('div','','watchSnapshot')
      line.append(node('small',shortTime(p.at)),node('span',p.ceiling==null?'行情':'上限 '+p.ceiling),node('span',p.min==null?'查無掛單':price(p.min,w.coin)+' · '+p.count+' 位'))
      extra.append(line)
    }
    box.append(extra)
    return box
  }
}
