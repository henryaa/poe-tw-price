import {$,amount,button,drop,go,labeled,native,node,send,showDialog} from './ui.mjs'
import {international} from './realm.mjs'
import {request} from './core.mjs'
import {addCustomFilters,formatQueryBody,publicLink} from './analysis.mjs'
import {extraRow} from './affixes.mjs'
import {loadCodex} from './codex-ui.mjs'
import {historyFor,exchangeBook,exchangeNote} from './exchange.mjs'
import {shortCoin} from './board.mjs'
import {encounters,encounter,relatedKey,earnings,priced,quoteJob,listingQuote,craftOptions,craftSummary} from './market-tools.mjs'

const div=(cls,text='')=>node('div',text,cls)
const note=text=>node('small',text,'labNote')
const clock=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23',minute:'2-digit'}).format(t)
const numeric=input=>input.value===''||!input.validity.valid?null:input.valueAsNumber
function field(label,value,max=1e9){
  const el=node('input')
  el.type='number';el.inputMode='decimal';el.min=0;el.step='any';el.max=max
  el.value=value??'';el.placeholder='待填';el.setAttribute('aria-label',label)
  return el
}
export function trendView(book,deal){
  const series=historyFor(book,deal.tag)
  if(series.length<2)return
  const root=node('details','','trend')
  const toggle=node('summary','成交走勢 · 近七天')
  const cap=node('strong'),readout=note(''),range=node('input')
  range.type='range';range.min=0;range.max=series.length-1;range.value=range.max
  range.setAttribute('aria-label','選擇成交時段')
  const prices=series.map(p=>p.price),low=Math.min(...prices),high=Math.max(...prices)
  const start=series[0].time,span=series.at(-1).time-start
  const pct=100*(prices.at(-1)/prices[0]-1)
  const x=p=>8+484*(p.time-start)/span,y=p=>high===low?46:82-72*(p.price-low)/(high-low)
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 500 94')
  svg.setAttribute('aria-label','完整小時成交價，缺值時留白')
  const mark=(name,attributes)=>{
    const el=document.createElementNS(svg.namespaceURI,name)
    for(const [k,v] of Object.entries(attributes))el.setAttribute(k,v)
    svg.append(el)
    return el
  }
  let d=''
  for(const [i,p] of series.entries()){
    d+=(i&&p.time-series[i-1].time===3600000?'L':'M')+x(p)+' '+y(p)
    mark('circle',{cx:x(p),cy:y(p),r:1.65,fill:'var(--jade)'})
  }
  mark('path',{d,stroke:'var(--jade)',fill:'none','stroke-width':2})
  const cursor=mark('circle',{r:5,fill:'var(--gold)'})
  const unit=shortCoin(deal.unit)
  cap.textContent='區間 '+(pct>0?'+':'')+pct.toFixed(2)+'%　低 '+amount(low)+' ／ 高 '+amount(high)+' '+unit
  range.oninput=()=>{
    const p=series[Number(range.value)]
    cursor.setAttribute('cx',x(p));cursor.setAttribute('cy',y(p))
    readout.textContent=clock(p.time)+'　'+amount(p.price)+' '+unit+'　成交量 '+amount(p.volume)+' '+shortCoin(deal.volumeUnit)
  }
  range.oninput()
  root.append(toggle,cap,svg,range,readout,note(clock(start)+' 至 '+clock(start+span)+' · '+series.length+' 個完整時段 · 台灣時間'))
  return root
}
let serial=800000000
export class MarketPanel{
  constructor(state,gear){
    this.state=state;this.gear=gear
    this.dialog=$('marketLab')
    this.body=$('labBody');this.status=$('labStatus');this.run=$('labRun')
    this.menu=button('獵星 · 王戰收益',()=>this.hunt(this.activeKey||'sevira',this.state().sheet),'miniBtn')
    this.menu.id='openHunt';this.menu.hidden=true
    $('openCodex').after(this.menu)
    $('labClose').onclick=()=>this.close()
    this.dialog.onclose=()=>{if(!this.dialog.open)this.stop()}
  }
  mount(sheet){
    this.close()
    this.activeKey=null
    this.menu.hidden=international||this.state().game!==2||!this.state().market
    $('labShortcut')?.remove()
    if(this.menu.hidden||!sheet)return
    const add=(label,run,host)=>{
      const b=button(label,run,'link')
      b.id='labShortcut';host.prepend(b)
    }
    if(sheet.rare&&!sheet.waystone&&!sheet.tablet&&!sheet.unid&&sheet.base&&this.gear.db?.bases[this.gear.db.byName.get(sheet.base)||sheet.base]){
      add('琢玉',()=>this.craft(sheet),$('itemButtons'))
    }else if(sheet.bulk||sheet.unique){
      const {db}=this.state()
      const show=key=>{
        const active=this.state().sheet
        if(!key||(active?.source||active)!==sheet||$('labShortcut'))return
        this.activeKey=key
        add('關聯比價',()=>this.hunt(key,sheet),$('notice'))
      }
      if(sheet.bulk)show(encounters.find(e=>e[2].includes(sheet.tag))?.[0])
      else loadCodex().then(data=>show(relatedKey(data,sheet,db))).catch(()=>{})
    }
  }
  close(){
    this.revision=(this.revision||0)+1
    this.stop()
    this.dialog.close()
  }
  stop(text){
    clearTimeout(this.timer)
    if(this.queue){
      for(const r of [this.queue.current,...this.queue.work])if(r?.source&&/等待取價|查詢中/.test(r.source.textContent))r.source.textContent='未完成取價'
    }
    this.pending=null;this.queue=null
    if(this.run)this.run.textContent=this.runLabel||'取價'
    if(text)this.status.textContent=text
  }
  open(title){
    this.stop()
    this.revision=(this.revision||0)+1
    this.context=this.state()
    this.body.replaceChildren()
    $('labTitle').textContent=title
    this.status.textContent='';this.run.hidden=true
    showDialog('marketLab')
    this.dialog.scrollTop=0
    return this.revision
  }
  valid(){
    const s=this.state()
    return !international&&this.dialog.open&&s.game===2&&s.league===this.context.league&&this.context.market===s.market
  }
  async hunt(key,current=null){
    const rev=this.open('獵星 · 關聯比價與王戰收益')
    this.body.append(note('讀取掉落圖鑑…'))
    try{
      const data=await loadCodex()
      if(rev!==this.revision||!this.valid())return
      this.huntForm(data,key,current)
    }catch{this.body.replaceChildren(note('無法開啟本機掉落表，請重試。'))}
  }
  huntForm(data,key,current){
    const {db,league}=this.context
    const boss=encounter(data,key,db)
    this.unit='exalted'
    this.body.replaceChildren()
    const bar=div('labBar')
    const select=drop('huntBoss',encounters.map(([k,t])=>[k,t]),key,k=>{this.stop();this.huntForm(data,k,null)})
    const minutes=field('單場分鐘',5,1440),extra=field('其他成本',0)
    minutes.id='huntMinutes';extra.id='huntCost'
    bar.append(labeled('首領或場次',select),labeled('單場分鐘',minutes),labeled('其他成本 · Ex',extra))
    const summary=div('labMetrics'),info=note('')
    summary.id='huntSummary'
    this.body.append(bar,note(league+' · 每場以崇高石 Ex 計價。可手填單價，輸入 0 表示不計價。'),summary,info)
    const tickets=[],drops=[]
    const recalc=()=>{
      const read=r=>({name:r.item.name||r.item.tw,price:numeric(r.price),qty:numeric(r.qty),active:r.enabled?.checked,
        rate:r.rate?numeric(r.rate):null,pool:r.item.mode==='pool'})
      const result=earnings(tickets.map(read),drops.map(read),numeric(minutes),numeric(extra))
      summary.replaceChildren()
      const cost=tickets.reduce((n,r)=>n+(numeric(r.qty)??0)*(numeric(r.price)??0),0)
      const known=tickets.every(r=>numeric(r.price)!=null&&numeric(r.qty)>0)
      for(const [label,n] of [['整組門票',known?cost:null],['期望掉落',result.revenue],['單場淨利',result.profit],['每小時淨利',result.hourly]]){
        const cell=div('labMetric')
        cell.append(note(label),node('strong',n==null?'—':amount(n),n<0?'loss':''))
        summary.append(cell)
      }
      info.textContent=result.missing.length?'尚需核對 · '+result.missing.join('、'):
        '單場損益兩平門票上限 '+amount(result.breakEven)+' Ex · 已含其他成本 '+amount(numeric(extra))+' Ex · 僅計勾選項目'
    }
    const add=(item,ticket)=>{
      const name=item.name||item.tw,price=field(name+' 單價'),qty=field(name+' 數量',item.qty||1,99999)
      qty.min=1;qty.step=1
      const row=div('labLine'),nameBox=div('labName'),source=note('未取價')
      const model={item,price,qty,source}
      const job=quoteJob(item,db,league,this.unit)
      model.job=job
      const title=node('strong',name)
      if(!ticket){
        const enabled=node('input')
        enabled.type='checkbox'
        enabled.checked=item.mode==='pool'&&['sevira','arbiter_divinity'].includes(key)||current?.name===name
        enabled.setAttribute('aria-label','計入 '+name)
        model.enabled=enabled;model.rate=field(name+' 每場機率',item.mode==='pool'?item.rate:null,100)
        nameBox.append(enabled)
      }
      nameBox.append(title)
      if(job)nameBox.append(button('交易站 ↗',()=>go(publicLink(job)),'link'))
      if(!ticket)nameBox.append(note([item.base,item.mode==='pool'?'池內估計 '+item.rate+'%':'機率待填'].filter(Boolean).join(' · ')))
      if(!job)source.textContent='對照未確認，請手填'
      nameBox.append(source)
      row.append(nameBox,labeled('數量',qty))
      if(!ticket)row.append(labeled('每場 %',model.rate))
      row.append(labeled('單價 Ex',price))
      if(current&&(current.name===name||current.tag&&item.tag===current.tag))row.classList.add('current')
      price.oninput=()=>{model.manual=price.value!=='';source.textContent=model.manual?'手填':'未取價'}
      row.oninput=()=>{if(this.queue)this.stop('已停止取價，保留手填值。');recalc()}
      this.body.append(row)
      ;(ticket?tickets:drops).push(model)
    }
    this.body.append(node('h3','入場材料'))
    for(const t of boss.tickets)add(t,true)
    const tools=div('flex')
    tools.append(node('h3','關聯傳奇'),button('全選',()=>toggleAll(true),'link'),button('清空勾選',()=>toggleAll(false),'link'))
    const toggleAll=checked=>{
      if(this.queue)this.stop('已停止取價。')
      for(const r of drops)r.enabled.checked=checked
      recalc()
    }
    this.body.append(tools,note('每場機率 × 數量 × 單價。池內機率預設每場抽一次，請按實際條件修改。未勾選、其他掉落和特殊獎勵不計。'))
    for(const item of boss.drops)add(item,false)
    this.body.append(note('機率來源 · PoE2Lab '+data.meta.updated+' 社群估計。交易版材料和任務物品請分開核對。'))
    extra.oninput=minutes.oninput=recalc
    recalc()
    this.configure('更新台服價格',()=>[...tickets,...drops.filter(r=>r.enabled.checked)].filter(r=>r.job&&!r.manual),recalc,true)
  }
  craft(sheet){
    this.open('琢玉 · 裝備打造潛力')
    const {db,currentText,league}=this.context
    this.unit='divine'
    const item=this.gear.item
    const summary=craftSummary(sheet,item,currentText,this.gear.db)
    const base=sheet.base
    const cap=summary.free?'空前綴 '+summary.free[0]+' ／ 空後綴 '+summary.free[1]:'空位未知 · 請複製進階說明'
    const top=div('craftTop')
    top.append(node('strong',base+' · '+sheet.kind+' · 物等 '+(sheet.lvl||'未知')),node('b',cap),
      note('辨識機制 · '+(summary.states.join('、')||'未見特殊標記')))
    if(summary.locked)top.append(node('div','偵測到汙染、鏡像或聖化，不能依一般裝備空位判斷可否加工。','warning'))
    if(this.forge)top.append(button('進入天工 · 規劃打造',()=>{this.close();this.forge.open(currentText)},'fgMain'))
    this.body.append(top)
    if(summary.groups.length){
      const box=node('details')
      box.append(node('summary','現有詞綴 · '+summary.groups.length+' 組'))
      for(const group of summary.groups)box.append(div('craftGrade',group.label+'　'+group.text))
      this.body.append(box)
    }
    this.body.append(node('h3','同底材成品行情'),note(league+' · 比對同底材稀有裝。勾選目標後，用所列區間查交易站。'))
    const result=div('craftQuote'),picked=div('craftPicks'),query=node('input'),list=div('craftList')
    query.type='search';query.placeholder='搜尋高階詞綴，如生命、移動速度';query.id='craftSearch'
    const options=craftOptions(this.gear.db,db.trade,base,sheet.lvl)
    const selected=new Map()
    const row={source:result}
    const refresh=()=>{
      if(this.queue)this.stop('目標變更，請重新取價。')
      else if(!this.run.hidden)this.status.textContent='按「查成品行情」更新目前目標。'
      const job=request({base,rare:true},2,league,{currency:'divine',status:'available'})
      job.body.query.filters.type_filters.filters.rarity.option='rare'
      const custom=[...selected.values()].map(t=>{
        const stat=extraRow(t.entry)
        stat.roll={min:t.min,max:t.max}
        return stat
      })
      addCustomFilters(job.body.query,custom)
      row.job=job
      picked.replaceChildren(...[...selected.values()].map(t=>button(t.entry.label+' '+t.tier+' ×',()=>{
        selected.delete(t.entry.id);refresh();draw()
      },'chip')))
      result.textContent=(selected.size?selected.size+' 條目標':'不限詞綴')+' · 待查詢'
    }
    const draw=()=>{
      list.replaceChildren()
      const word=query.value.trim().toLowerCase().replace(/\s/g,'')
      for(const t of options){
        if(word&&!t.entry.terms.some(s=>s.includes(word))&&!t.entry.label.includes(word))continue
        const line=button('',()=>{
          if(selected.get(t.entry.id)===t)selected.delete(t.entry.id)
          else selected.set(t.entry.id,t)
          const y=list.scrollTop;refresh();draw();list.scrollTop=y
        },'craftOption')
        line.setAttribute('aria-pressed',String(selected.get(t.entry.id)===t))
        line.append(node('span',t.entry.label),node('strong',t.kind+' '+t.tier+'　'+(t.average?'均值 ':'')+t.min+(t.min===t.max?'':'–'+t.max)))
        list.append(line)
      }
      if(!list.childElementCount)list.append(note('沒有能核對的高階詞綴。'))
    }
    query.oninput=draw
    this.body.append(result,button('查看同底材掛單 ↗',()=>go(publicLink(row.job)),'link'),picked,
      node('h3','此物等的高階範圍 · '+options.length+' 項'),
      note('依 PoB 2 v0.26.0 一般詞綴池推定。未判斷詞綴互斥、特殊上限或能否實際打造。多行複合詞按同一個原始標頭計數。'),query,list)
    refresh();draw()
    this.configure('查成品行情',()=>[row],()=>{},false)
  }
  configure(label,getRows,redraw,book){
    this.runLabel=label
    this.run.hidden=!native
    this.run.textContent=label
    this.status.textContent=native?'取價使用台服資料。掛單為首批賣家中位數。':'網頁版請開啟交易站核價。'
    this.run.onclick=()=>{
      if(this.queue){this.stop('已停止，保留已取得的資料。');return}
      const work=getRows()
      if(!work.length){this.status.textContent='沒有待更新的項目。清空手填單價即可重新取價。';return}
      if(!this.valid())return
      this.queue={work,redraw,total:work.length}
      this.run.textContent='停止'
      for(const r of work){
        r.waited=false
        if(r.price)r.price.value=''
        r.source.textContent='等待取價'
      }
      redraw()
      if(book)this.dispatch('exchangeValue',{})
      else this.next()
    }
  }
  dispatch(action,params){
    if(!this.valid()){this.stop();return}
    const id=++serial
    this.pending={id,action}
    this.status.textContent=action==='exchangeValue'?'讀取台服成交…':'查價 '+(this.queue.total-this.queue.work.length)+' / '+this.queue.total
    this.timer=setTimeout(()=>this.stop('取價逾時，請稍後重試。'),26000)
    send({action,id,game:2,league:this.context.league,...params})
  }
  next(){
    const q=this.queue
    if(!q||!this.valid()){this.stop();return}
    if(!q.work.length){this.stop('取價完成 · '+this.context.league+' · '+clock(Date.now()));return}
    q.current=q.work.shift()
    const job=q.current.job
    q.current.source.textContent='查詢中…'
    this.dispatch('price',{op:job.op,body:JSON.stringify(formatQueryBody(job)),sampleOnly:true})
  }
  accept(msg){
    if(!this.queue||this.pending?.id!==msg.id||!this.valid())return
    const q=this.queue
    const reading=this.pending.action==='exchangeValue'
    if(msg.type!==(reading?'exchangeValue':'result'))return
    clearTimeout(this.timer);this.pending=null
    if(!reading&&msg.retry>0&&msg.retry<=30&&!q.current.waited&&String(msg.error).includes('查詢間隔未到')){
      q.current.waited=true
      q.work.unshift(q.current)
      this.status.textContent='等待查詢間隔 · '+msg.retry+' 秒'
      this.timer=setTimeout(()=>this.next(),msg.retry*1000+250)
      return
    }
    if(msg.error||msg.retry){this.stop(msg.retry?'交易站限流，請等 '+msg.retry+' 秒再試。':msg.error);return}
    if(reading){
      if(msg.league!==this.context.league){this.stop('無法核對聯盟，已停止。');return}
      q.book=exchangeBook(msg)
      q.work=q.work.filter(row=>{
        const value=row.item?.tag&&priced(q.book,row.item.tag,1,this.unit)
        if(!value)return true
        row.price.value=Number(value.amount.toPrecision(6))
        row.source.textContent='成交 · '+exchangeNote(value.deal)
        return false
      })
      q.redraw();this.next();return
    }
    const row=q.current,rows=Array.isArray(msg.rows)?msg.rows:[]
    const value=listingQuote(rows,this.unit,q.book)
    if(value){
      if(row.price)row.price.value=Number(value.price.toPrecision(6))
      row.source.textContent=(value.converted?'掛單折合 ':'掛單 ')+amount(value.price)+' '+shortCoin(this.unit)+' · '+value.count+' 位賣家'+(value.count<3?' · 樣本少':'')
    }else row.source.textContent='無可用掛單'+(row.price?'，請手填':'')
    q.redraw()
    if(!q.work.length){this.next();return}
    this.timer=setTimeout(()=>this.next(),(row.job.op==='exchange'?4600:2600)+1000*(this.context.prefs.buffer||0))
  }
}
