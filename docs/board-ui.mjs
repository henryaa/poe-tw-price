import {scaleMark} from './value-ui.mjs'
import {international} from './realm.mjs'
import {$,button,choices,go,native,node,send,setText,showDialog,toast} from './ui.mjs'
import {publicLink} from './analysis.mjs'
import {exchangeLabel,exchangeNote,exchangeSource,periodLabel} from './exchange.mjs'
import {cropGrid,matchingGrid,recognitionIndex,rememberGrid,sameGridContent,scanBoard} from './board-vision.mjs'
import {ScanQueue,measureCoins,spotName,priceItem,labelCoin,ratesFor,lineFor,rankings,rateBook,readPrices,shortCoin,equivalents,boardExtremes,uniqueTasks,validateQuantity} from './board.mjs'

let templates
async function library(){
  templates??=fetch(new URL('./data/board.json',import.meta.url)).then(res=>{
    if(!res.ok)throw Error()
    return res.json()
  }).then(recognitionIndex).catch(()=>{templates=null;throw Error('外觀資料暫時無法讀取，請重試。')})
  return templates
}
function decode(data){
  if(typeof data!=='string'||!data||data.length>2800000)throw Error('無法取得快照。')
  const raw=atob(data),pixels=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)pixels[i]=raw.charCodeAt(i)
  return new Blob([pixels],{type:'image/jpeg'})
}
async function snapshot(file){
  if(!file||file.size>25000000||!/^image\/(png|jpeg|webp|bmp)$/.test(file.type))throw Error('請使用 25 MB 以內的 PNG、JPEG、WebP 或 BMP 畫面。')
  const bitmap=await createImageBitmap(file).catch(()=>{throw Error('截圖無法讀取，請使用清晰的遊戲畫面。')})
  try{
    const {width:w,height:h}=bitmap
    if(w<90||h<90||w*h>36000000)throw Error('畫面尺寸不符，請選擇清晰的完整物品頁。')
    const scale=Math.min(1,2880/w,1440/h)
    const canvas=node('canvas')
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    return {canvas,w,h}
  }finally{bitmap.close()}
}
function sameImage(a,b){
  if(a.width!==b.width||a.height!==b.height)return false
  const old=new Uint32Array(a.data.buffer,a.data.byteOffset,a.data.byteLength/4)
  const fresh=new Uint32Array(b.data.buffer,b.data.byteOffset,b.data.byteLength/4)
  for(let i=0;i<old.length;i++)if(old[i]!==fresh[i])return false
  return true
}
function getPoint(canvas,e){
  const rect=canvas.getBoundingClientRect()
  // object-fit: contain 在窄窗會留邊，必須以實際圖像的原點和縮放比換算。
  const scale=Math.min(rect.width/canvas.width,rect.height/canvas.height)
  const left=rect.x+(rect.width-canvas.width*scale)/2,top=rect.y+(rect.height-canvas.height*scale)/2
  return {x:Math.round(Math.max(0,Math.min(canvas.width,(e.clientX-left)/scale))),
          y:Math.round(Math.max(0,Math.min(canvas.height,(e.clientY-top)/scale)))}
}
const rateFields=[['divine','rateDivine'],['chaos','rateChaos'],['chance','rateChance']]
const bySpot=(a,b)=>a.row-b.row||a.col-b.col
const countUnits=q=>q.count?q.count+' 位賣家'+(q.count<3?' · 樣本少':''):'計價基準'
const number=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:4})
const heading=['物品行情','其他通貨','底材參考 · 不含隨機詞綴','底材 · 其他通貨','等候或沒有報價','待核對 · 不計入行情']
const chooseDemo=[
  [0,0,1,1,'左旋提升之兆',76,'exalted'],[2,0,2,2,'唐克哈特',2.1,'divine'],
  [5,0,1,1,'還價之兆',11,'exalted'],[6,0,1,1,'大幅提升之兆',12,'chaos'],
  [7,0,2,1,'天生權利扣環',2.5,'divine'],[10,0,1,1,'改善之兆',37,'exalted'],
  [0,1,1,1,'混沌稀有度之兆',118,'exalted'],[4,1,1,1,'左旋提升之兆',76,'exalted'],
  [6,1,1,1,'',0,''],[0,2,2,2,'奢華便鞋',29,'exalted'],[3,2,1,1,'永恆凝視',2,'divine'],
  [7,2,2,4,'末日之門',3,'divine'],[5,3,1,1,'改善之兆',37,'exalted'],
  [9,3,2,1,'獵首',6.5,'divine'],[2,4,1,1,'復興之兆',2.5,'chance'],[4,5,2,2,'希塞格之爪',1,'divine']
]
export class BoardPanel {
  constructor(state){
    this.state=state
    this.epoch=0
    this.queue=new ScanQueue(send,tick=>this.update(tick))
    this.manual={}
    this.bind()
  }
  bind(){
    $('openBoard').onclick=()=>this.open()
    $('board').onclose=()=>{
      if($('board').open)return
      if(this.example||!this.source&&!this.loading)this.reset()
      this.summary()
      if(!native&&location.hash==='#board')history.replaceState(history.state,'',location.pathname+location.search)
    }
    $('boardResume').onclick=()=>this.open()
    $('boardDiscard').onclick=()=>this.clear()
    $('boardPause').onclick=()=>{if(this.queue.running){this.queue.stop('已暫停');this.update()}}
    $('boardChoose').onclick=()=>$('boardFile').click()
    $('boardFile').onchange=()=>{
      const f=$('boardFile').files[0];$('boardFile').value=''
      if(f)this.load(f)
    }
    $('board').addEventListener('paste',e=>{
      if(e.clipboardData?.files?.length){
        e.preventDefault()
        this.load(e.clipboardData.files[0])
      }
    })
    $('boardTry').onclick=()=>this.demo()
    $('boardRun').onclick=()=>{
      if(this.queue.running){this.queue.stop('已暫停');this.update()}
      else this.run(this.queue.message==='查詢完成',true)
    }
    $('boardRateRefresh').onclick=()=>{
      if(!this.queue.running&&this.queue.message==='查詢完成')this.run('rates',true)
    }
    choices($('boardUnit'),measureCoins,'divine')
    for(const k of ['boardSort','boardScope','boardUnit'])$(k).onchange=()=>{this.update();$('boardList').scrollTop=0}
    $('boardRateApply').onclick=()=>{
      const rates={}
      for(const [k,id] of rateFields){
        const el=$(id)
        if(el.validity.badInput||el.value&&!(Number(el.value)>=.000001&&Number(el.value)<=1e9)){
          this.notice('匯率請輸入大於 0 的數字或留白。');el.focus();return
        }
        if(el.value)rates[k]=Number(el.value)
      }
      this.manual=rates
      $('boardRates').open=false
      this.notice('');this.update()
    }
    $('boardSave').onclick=()=>this.save()
    $('boardText').oninput=()=>{
      const text=$('boardText').value.trim()
      const field=$('boardMatches')
      field.replaceChildren()
      if(text.includes('\n')){
        const n=text.match(/堆疊數量\s*[:：]\s*([\d,]+)/)?.[1]
        $('boardQty').value=n?n.replaceAll(',',''):'1'
        return
      }
      if(text&&text.length<=40){
        const matches=[...this.market.db.names.keys()].filter(v=>v.includes(text)&&v!==text).slice(0,7)
        for(const n of matches)field.append(this.pickName(n))
      }
    }
    $('boardMap').onclick=e=>{
      const {x,y}=getPoint($('boardMap'),e)
      const {pad,cell}=this.layout
      const col=Math.floor((x-pad)/cell),row=Math.floor((y-pad)/cell)
      const found=this.lines.find(t=>col>=t.col&&row>=t.row&&col<t.col+t.w&&row<t.row+t.h)
      if(found)this.select(found,true)
      else if(!this.example&&col>=0&&row>=0&&col<this.grid.cols&&row<this.grid.rows){
        this.edit({col,row,w:1,h:1,at:spotName(col,row),quantity:1,suggestions:[],name:''})
      }
    }
    this.bindCrop()
  }
  reset(carry=false){
    this.epoch++
    this.loading=false;this.channel=null
    if(!carry)this.queue.stop()
    this.results=[];this.ranks=null;this.corner=null;this.rect=null;this.pointer=null
    this.rates=null;this.sources=null;this.layout=null
    this.showFrame('')
    this.source=null;this.pixels=null;this.grid=null;this.lines=[]
    this.selection=null;this.editing=null;this.example=false;this.demoCache=null
    this.manual={};this.followTop=true
    $('boardCols').value='12';$('boardRows').value='10'
    $('boardRates').open=false
    for(const [,id] of rateFields)$(id).value=''
    $('boardNotice').hidden=$('boardBody').hidden=$('boardCropBox').hidden=true
    $('boardIntro').hidden=false
    $('boardTry').disabled=false
    $('boardText').value=''
    for(const id of ['boardRange','boardList','boardPicked','boardMatches','boardChoices'])$(id).replaceChildren()
    for(const c of [$('boardCrop'),$('boardMap')])c.width=c.height=1
    this.summary()
  }
  get cache(){return this.example?this.demoCache:this.queue.cache}
  notice(text){setText($('boardNotice'),text)}
  clear(){
    this.frame=null
    this.reset()
    if($('boardFix').open)$('boardFix').close()
    if($('board').open)$('board').close()
  }
  summary(){
    const saved=!this.example&&(this.loading||!!this.source)
    $('boardExit').textContent=saved?'收起':'關閉'
    $('boardExit').title=saved?'保留這頁與進度，稍後可按「回到掃價」':''
    $('boardSession').hidden=!saved||$('board').open
    $('boardPause').hidden=!this.queue.running
    if($('boardSession').hidden)return
    const q=this.queue
    $('boardBrief').textContent=this.loading?'辨識中…':!$('boardCropBox').hidden?'等待框選':
      (this.lines.length+' 個位置　'+(q.running?(q.total-q.remaining)+' / '+q.total:q.message))
    if(!this.loading&&q.running)$('boardBrief').append(node('span','　'+q.message,'boardJob'))
  }
  open(msg){
    if(international){toast('整頁掃價目前只支援台服。');return}
    const {game,market,league,prefs}=this.state()
    if(game!==2||!market){toast('整頁掃價請先選擇 PoE 2。');return}
    try{ratesFor(league)}catch(e){toast(e.message);return}
    if(this.market!==market||this.league!==league)this.clear()
    this.market=market;this.league=league
    $('boardLeague').textContent='PoE 2 · '+league
    $('boardHow').textContent=native?
      (prefs.board?'在商店或祭祀畫面按 '+prefs.board+'。':'整頁熱鍵已停用，可到設定重新指定。')+'也能選擇或貼上截圖。辨識後會依序查詢台服掛單。':
      '選擇或貼上 PoE 2 商店、祭祀截圖。網頁版能辨識位置並逐件前往交易站，整頁自動取價請用 Windows 版。'
    showDialog('board')
    this.summary()
    if(!this.source)$('board').scrollTop=0
    if(msg?.error)this.notice(msg.error)
    else if(msg?.data){
      try{this.load(decode(msg.data),msg)}catch(e){this.notice(e.message)}
    }else if(!this.loading&&this.grid)this.update()
  }
  async load(file,capture=null){
    const ticket=++this.epoch
    this.loading=true
    this.notice('正在本機辨識物品格…')
    $('boardTry').disabled=true
    $('boardBody').hidden=$('boardIntro').hidden=$('boardCropBox').hidden=true
    this.summary()
    try{
      const [{canvas:source,w,h},index]=await Promise.all([snapshot(file),library()])
      if(ticket!==this.epoch)return
      const pixels=source.getContext('2d').getImageData(0,0,source.width,source.height)
      const channel=capture?'game/'+(capture.width||w)+'/'+(capture.height||h):'file/'+w+'/'+h
      const previous=this.frame?.channel===channel?this.frame:null
      // 格內沒有改變時，保留手動核對、匯率、選取及查價佇列。場景動畫不會觸發重查。
      const comparable=previous&&this.channel===channel&&this.grid&&this.pixels
      const identical=comparable&&sameImage(this.pixels,pixels)
      if(identical||comparable&&matchingGrid(pixels,previous)&&sameGridContent(this.pixels,pixels,this.grid)){
        this.loading=false
        this.source=source;this.pixels=pixels
        $('boardBody').hidden=false
        this.notice('')
        this.showFrame(identical?'原頁接續':'沿用原框')
        this.summary();this.update()
        return
      }
      const result=scanBoard(pixels,index,null,previous)
      this.reset(!!result?.items.length)
      this.channel=channel;this.source=source;this.pixels=pixels;this.index=index
      this.detect(null,result,previous)
    }catch(e){
      if(ticket!==this.epoch)return
      this.loading=false
      $('boardBody').hidden=!this.grid
      $('boardCropBox').hidden=!!this.grid||!this.source
      $('boardIntro').hidden=!!this.source||!!this.grid
      this.notice((e.message||'無法辨識，請換用完整的物品格畫面。')+(this.source?' 仍保留上一張。':''))
      $('boardTry').disabled=false
      this.summary()
      if(this.grid)this.update()
    }
  }
  showFrame(label){
    setText($('boardFrame'),label)
  }
  detect(manual,result=scanBoard(this.pixels,this.index,manual),previous=null){
    if(!result||!result.items.length){
      const suggested=manual||result?.grid||matchingGrid(this.pixels,previous)
      this.notice(result?'框內沒有可辨識的物品。':'沒有找到可靠的格線。請框選物品格，確認欄數與列數。')
      this.crop(suggested)
      this.summary()
      return
    }
    this.grid=result.grid
    if(!result.reused)this.frame={...rememberGrid(this.pixels,this.grid),channel:this.channel}
    this.showFrame(manual?'手動框選':result.reused?'沿用原框':previous?'重新定位':'自動定位')
    this.lines=result.items.map(hit=>lineFor(hit,this.market,this.league))
    this.selection=null;this.followTop=true
    this.notice('')
    this.present()
  }
  demo(){
    this.reset()
    this.example=true;this.demoCache=new Map()
    this.grid={cols:12,rows:8,x:0,y:0,dx:50,dy:50}
    this.lines=chooseDemo.map(([col,row,w,h,name,price,coin])=>{
      const rowInfo=lineFor({at:spotName(col,row),col,row,w,h,name,certain:!!name,suggestions:name?[name]:['崇高石','高階崇高石','完美崇高石']},this.market,this.league)
      if(rowInfo.task){
        const offers=name==='獵首'?[[110,'chaos'],[6,'divine'],[650,'exalted']]:
          [[price,coin],[price*1.05,coin],[price*1.1,coin]]
        const prices=readPrices(offers.map(([amount,currency],seller)=>({amount,currency,seller,units:1})))
        this.demoCache.set(rowInfo.task.key,{prices,time:Date.now()})
      }
      return rowInfo
    })
    this.manual={divine:100,chaos:5,chance:10}
    for(const [k,id] of rateFields)$(id).value=String(this.manual[k])
    this.present()
  }
  present(){
    $('boardIntro').hidden=$('boardCropBox').hidden=true
    $('boardBody').hidden=false
    $('boardReframe').hidden=this.example
    $('byExchange').hidden=!native||this.example
    if($('byExchange').hidden&&$('boardSort').value==='exchange')$('boardSort').value='desc'
    $('boardRun').hidden=!native||this.example
    $('boardList').scrollTop=0;$('board').scrollTop=0
    this.summary()
    if(native&&!this.example)this.run()
    else this.update()
  }
  run(force=false,keep=false){
    if(this.example||!native||!this.lines.length)return
    if(!this.league||this.league!==this.state().league||this.market!==this.state().market){
      this.queue.stop('聯盟已變動，請重新掃描。');this.update();return
    }
    this.queue.start(uniqueTasks(this.lines,this.league),this.state().prefs.buffer,force,keep,true)
  }
  select(line,scroll=false){
    this.followTop=false
    this.selection=line
    for(const el of $('boardList').querySelectorAll('.boardLine')){
      const selected=el.dataset.spot===line.at
      el.setAttribute('aria-pressed',String(selected))
      if(selected&&scroll)el.scrollIntoView({block:'nearest'})
    }
    this.draw();this.detail()
  }
  rateView(pending){
    const {queue,manual,sources,example}=this
    const codes=rateFields.map(([k])=>k)
    const at=(n,full=false)=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hourCycle:'h23',
      ...(full?{month:'2-digit',day:'2-digit'}:{}),hour:'2-digit',minute:'2-digit'}).format(n)
    const label=k=>{
      const r=sources.get(k)
      if(!r)return '缺匯率'
      if(r.kind==='manual')return example?'示意':'手填'
      return (r.kind==='median24'?'24h 分時中位 ':r.kind==='hourly'?'單小時 ':r.kind==='day'?'24h 成交彙總 ':'掛單 ')+at(r.time)
    }
    const detail=codes.map(k=>{
      const t=sources.get(k)
      const desc=label(k)
      const info=t?.kind==='median24'?exchangeNote(t):t?.kind==='hourly'?'編年史台服 '+at(t.time,true)+'–'+at(t.time+3600000)+' 成交':
        t?.kind==='day'?'編年史台服 24h 成交 · '+shortCoin(t.unit)+' · '+at(t.time,true)+' 讀取':
        t?.kind==='listing'?'台服掛單 '+at(t.time,true)+' · '+t.count+' 位賣家':desc
      return shortCoin(k)+'　'+info
    })
    const kind=codes.every(k=>label(k)===label(codes[0]))?label(codes[0]):''
    const note=codes.map(k=>'1 '+shortCoin(k)+' = '+(sources.has(k)?number(sources.get(k).price)+' Ex':'—')).join('　')
    $('boardRates').hidden=!native&&!example
    $('boardRateNote').textContent=pending?'正在更新台服 D、C、Ex、Ch 匯率…':
      (sources.size?note+'　'+(kind||'來源詳見匯率'):'缺匯率 · 依原幣分組')
    $('boardRateSources').textContent=pending?'更新後將重新換算本頁價格。':detail.join('\n')
    $('boardRateRefresh').hidden=example||!native
    $('boardRateRefresh').disabled=queue.running||queue.message!=='查詢完成'
    $('boardRateRefresh').title=Object.keys(manual).length?'手填匯率仍優先，清空欄位再套用可恢復自動換算。':'只更新匯率，沿用本頁物品掛單。'
  }
  extremes(unit){
    const el=$('boardRange'),range=boardExtremes(this.results,unit)
    el.replaceChildren();el.hidden=!range||!native&&!this.example
    if(el.hidden)return
    const tag=range.base?'底材':this.queue.running?'已查':range.partial?'可比':'本頁'
    for(const [r,k,name] of [[range.low,'min','最低'],[range.high,'max','最高']]){
      const b=button('',()=>this.select(r.line,true),'boardEdge '+k)
      b.append(node('span',tag+name+' · '+r.line.at),node('strong',number(r.quote[k])+' '+shortCoin(unit)))
      b.title=r.line.name+' · 點選對照原格'
      el.append(b)
    }
  }
  valueCell(q,end){
    const x=end==='min'?q.low:q.high
    const cell=node('span','','boardValue '+end)
    const caption=(end==='min'?'最低價':'最高價')+' '+number(x.value)+' '+labelCoin(q.unit,this.market.db)
    cell.setAttribute('aria-label',caption)
    const estimated=x.coin!==q.unit
    const formatted=number(x.value)+' '+shortCoin(q.unit)
    cell.append(node('strong',(estimated?'≈ ':'')+formatted))
    if(estimated)cell.append(node('small',number(x.native)+' '+shortCoin(x.coin)))
    cell.title=caption+(estimated?'，原價 '+number(x.native)+' '+labelCoin(x.coin,this.market.db):'')
    return cell
  }
  valueTable(q){
    const table=node('table','','boardPrices')
    const headers=node('tr')
    headers.append(node('th',$('boardScope').value==='total'?'整疊':'單件'))
    const eq=equivalents(q,this.rates)
    if(!eq.some(p=>p.coin===q.unit))eq.unshift({coin:q.unit,min:q.min,max:q.max})
    for(const p of eq){
      const name=labelCoin(p.coin,this.market.db)
      const head=node('th',shortCoin(p.coin))
      head.title=name;head.setAttribute('aria-label',name)
      headers.append(head)
    }
    table.append(headers)
    for(const [key,title] of [['min','最低價'],['max','最高價']]){
      const row=node('tr','',key)
      row.append(node('th',title))
      for(const p of eq){
        const cell=node('td',p[key]==null?'—':number(p[key]))
        cell.title=labelCoin(p.coin,this.market.db)+(p[key]==null?' 暫缺匯率':'')
        row.append(cell)
      }
      table.append(row)
    }
    return table
  }
  update(tick=false){
    this.summary()
    if(!$('board').open||$('boardBody').hidden||!this.grid)return
    if(tick){$('boardStatus').textContent=(this.queue.total-this.queue.remaining)+' / '+this.queue.total+'　'+this.queue.message;return}
    const {cache,league,manual,lines,queue}=this
    const total=$('boardScope').value==='total',mode=$('boardSort').value,unit=$('boardUnit').value
    const pending=!!(native&&!this.example&&queue.pendingRates)
    const {rates,sources}=rateBook(cache,league,manual,Date.now(),mode==='exchange')
    this.rates=rates;this.sources=sources
    this.results=rankings(lines,cache,league,{total,unit,mode,rates,pending})
    const offered=this.results.filter(r=>r.quote).length,unknown=lines.filter(l=>!l.task).length
    const absent=this.results.filter(r=>r.group===4&&r.entry&&!r.entry.error&&!r.entry.prices?.length).length
    $('boardCount').textContent=lines.length+' 個位置 · '+((native||this.example)&&!pending?'有價 '+offered+' · ':'')+'待核 '+unknown+(absent?' · 無掛單 '+absent:'')
    this.rateView(pending)
    this.extremes(unit)
    $('boardStatus').textContent=this.example?'試用範例 · 價格、圖示與匯率均為示意':!native?'點選物品可帶往台服交易站':
      (queue.running?(queue.total-queue.remaining)+' / '+queue.total+'　':'')+queue.message
    $('boardRun').textContent=queue.running?'暫停':queue.message==='查詢完成'?'重新查價':'繼續查價'
    $('boardRun').disabled=!lines.some(l=>l.task)
    $('boardProgress').hidden=!queue.running
    if(queue.running){
      $('boardProgress').max=Math.max(1,queue.total)
      $('boardProgress').value=queue.total-queue.remaining
    }
    $('boardFoot').textContent=this.example?'試用資料並非當前市價。選擇截圖即可辨識自己的物品頁。':native?
      '依首批有效掛單換算高低價，非成交價。中位數每位賣家只計最低價。'+(total?'整疊依核對數量計算。':'單件價不含金幣或貢品。'):'Windows 版可自動查整頁掛單並排序。圖示只能辨識外觀，請核對原件。'
    if(mode==='exchange'&&!pending){
      $('boardFoot').textContent=(this.results.some(r=>r.exchange)?
        '通貨按交換成交參考排序，優先採用 24h 分時成交價中位數。':'此頁暫無台服通貨成交參考。')+
        '高低價只計掛單。其他項目依最高掛價排列。'
    }
    const list=$('boardList'),pos=list.scrollTop
    const focus=list.contains(document.activeElement)?document.activeElement.dataset.spot:null
    const active=this.results.find(r=>r.line===this.selection)
    if(this.followTop||!active)this.selection=this.results[0]?.line
    this.ranks=new Map()
    let rank=0,last=''
    const nodes=[]
    for(const r of this.results){
      const {line:l,quote:q,entry,exchange}=r
      const byDeal=mode==='exchange'&&exchange
      const section=byDeal?'交換成交 · '+shortCoin(exchange.unit):mode==='position'?'原始位置':!native&&!this.example?l.task?'已辨識':'待核對':
        heading[r.group]+([1,3].includes(r.group)?' · '+labelCoin(q.unit,this.market.db):'')
      if(section!==last){
        const group=node('h4','','boardGroup')
        group.append(node('span',section))
        if((native||this.example)&&(r.group<=3||mode==='position'||byDeal)){
          group.append(node('span',byDeal?'最低掛價':'最低價','min'),node('span',byDeal?'最高掛價':'最高價','max'))
        }
        nodes.push(group);last=section;rank=0
      }
      const b=button('',()=>this.select(l),'boardLine')
      b.dataset.spot=l.at;b.setAttribute('aria-pressed',String(this.selection===l))
      const place=node('span',l.at,'boardPlace')
      if((q||byDeal)&&mode!=='position'){
        rank++
        if(rank<=3&&(mode==='exchange'?byDeal:r.group<=1)){
          this.ranks.set(l.at,rank)
          b.classList.add('topRank')
          place.title=labelCoin(byDeal?exchange.unit:q.unit,this.market.db)+'組第 '+rank+' 名'
        }
      }
      const description=node('span','','boardWhat')
      const guess=l.suggestions[0]
      const title=l.name||(!guess?'無法確認':'可能是'+guess)
      description.append(node('strong',title+(l.quantity>1?' ×'+l.quantity:'')))
      if(q)scaleMark(description,q.low.native,q.low.coin,league,rates)
      const sample=q?.count?q.count+' 位'+(q.count<3?' · 樣本少':''):
        l.suggestions.length>1&&!l.name?'候選 '+l.suggestions.length+' 項':''
      description.append(node('small',[l.type,mode==='median'&&q?'中位 '+number(q.amount)+' '+shortCoin(q.unit):sample,
        q?.others.length?'另有未換算':''].filter(Boolean).join(' · ')))
      if(exchange){
        const tag=periodLabel(exchange.deal)
        const value=node('small',tag+' ≈ '+number(exchange.value)+' '+shortCoin(exchange.unit),'boardDeal')
        value.title=exchangeNote(exchange.deal)
        description.append(value)
      }
      b.append(place,description)
      if(q&&(native||this.example)){
        b.append(this.valueCell(q,'min'),this.valueCell(q,'max'))
      }else{
        const note=!l.task?'核對名稱':!native?'前往查價':pending?'待換算':entry?.error?'查詢失敗':entry?'無掛單':
          l.task===queue.current?.task?'查詢中…':queue.running?'排隊中':'尚無報價'
        b.append(node('small',note,'boardEmpty'))
      }
      nodes.push(b)
    }
    list.replaceChildren(...nodes)
    list.scrollTop=pos
    if(focus)nodes.find(v=>v.dataset.spot===focus)?.focus({preventScroll:true})
    this.draw();this.detail()
  }
  detail(){
    const l=this.selection
    const box=$('boardPicked')
    box.replaceChildren()
    if(!l)return
    const {quote:q,entry,exchange}=this.results.find(r=>r.line===l)
    const caption=node('div','','boardKicker')
    caption.append(node('strong',l.at+'　'+(l.name||'待核對外觀')))
    const actions=node('div','','flex')
    if(!this.example)actions.append(button('核對／補詞綴',()=>this.edit(l),'chip'))
    if(l.task)actions.append(button('交易站 ↗',()=>{
      const link=publicLink(l.task.job)
      if(link.length>18500){this.notice('交易連結過長，請改用一般物品查價。');return}
      go(link)
    },'chip'))
    box.append(caption)
    if(exchange){
      const {deal,qty,unit,value}=exchange
      const converted=unit===deal.unit?'':'（約 '+number(value)+' '+shortCoin(unit)+'）'
      const note=node('div','','dealDetail')
      note.append(node('strong','通貨交換 · '+(qty>1?qty+' 件':'單件')+' ≈ '+exchangeLabel(deal,qty)+converted),
        button('台服來源 ↗',()=>go(exchangeSource(deal)),'link'),node('small',exchangeNote(deal)))
      box.append(note)
    }
    if(q&&(native||this.example)){
      const info=node('p','中位 '+number(q.amount)+' '+shortCoin(q.unit)+' · '+countUnits(q)+(q.listings?' · '+q.listings+' 筆':''))
      const src=node('small','原始掛價　最低 '+number(q.low.native)+' '+shortCoin(q.low.coin)+'　最高 '+number(q.high.native)+' '+shortCoin(q.high.coin),'boardOriginal')
      box.append(this.valueTable(q),info)
      if(q.count&&q.estimated)box.append(src)
      for(const extra of q.others){
        box.append(node('small','另外列出（未換算）　'+number(extra.min)+' ～ '+number(extra.max)+' '+labelCoin(extra.unit,this.market.db),'boardUnpriced'))
      }
    }else{
      const value=entry?.error||(!l.task?'外觀不明或同圖多名，請選擇名稱或貼上物品。':!native?'可開啟台服搜尋這件物品。':
        this.queue.pendingRates?'正在更新匯率，完成後會重排。':entry?'這批沒有可比較的掛單。':this.queue.running?'正在等候台服報價。':'按「繼續查價」取得報價。')
      box.append(node('p',value))
    }
    if(this.example){
      caption.append(node('span','第 '+(l.col+1)+' 欄 · 第 '+(l.row+1)+' 列'))
    }else box.append(actions)
    const hint=l.type==='底材'?'僅供底材參考，不含隨機詞綴。':l.type==='傳奇'?'同名傳奇，請核對數值與版本。':l.type==='通貨'?'數量 '+l.quantity+' 件，請核對堆疊。':l.type==='含詞綴'?'已採用貼上物品的預設查價條件。':''
    if(hint)box.append(node('small',hint))
  }
  draw(){
    const canvas=$('boardMap'),g=this.grid
    const cell=68,pad=35
    const w=g.cols*cell,h=g.rows*cell
    this.layout={pad,cell}
    canvas.width=w+pad+5;canvas.height=h+pad+5
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#110f0d';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.font='bold 21px Segoe UI';ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillStyle='#cbb68a'
    for(let i=0;i<g.cols;i++)ctx.fillText(String.fromCharCode(65+i),pad+(i+.5)*cell,16)
    for(let i=0;i<g.rows;i++)ctx.fillText(String(i+1),15,pad+(i+.5)*cell)
    if(this.source)ctx.drawImage(this.source,g.x,g.y,g.cols*g.dx,g.rows*g.dy,pad,pad,w,h)
    if(this.example){
      for(let i=0;i<g.cols;i++)for(let j=0;j<g.rows;j++){
        ctx.fillStyle='#211c17';ctx.fillRect(pad+i*cell+1,pad+j*cell+1,cell-2,cell-2)
        ctx.strokeStyle='#332c24';ctx.strokeRect(pad+i*cell+4,pad+j*cell+4,cell-8,cell-8)
      }
    }
    for(const t of this.lines){
      const x=pad+cell*t.col,y=pad+cell*t.row,ww=cell*t.w,hh=cell*t.h
      const rank=this.ranks.get(t.at)
      if(this.example){
        ctx.fillStyle='#17202c';ctx.fillRect(x+1,y+1,ww-2,hh-2)
        const length=Math.min(ww,hh)*.33
        const cc=['#e9c980','#8bd2d4','#c3a0e8','#d37a4d'][(t.row+t.col)%4]
        ctx.save();ctx.translate(x+ww/2,y+hh/2)
        ctx.strokeStyle=cc;ctx.lineWidth=3;ctx.fillStyle=cc+'35'
        const n=t.type==='傳奇'?6:4
        for(let i=0;i<2;i++){
          ctx.beginPath()
          for(let j=0;j<n;j++){
            const a=j*2*Math.PI/n+i*.34
            ctx.lineTo(Math.sin(a)*length*(1-i*.33),Math.cos(a)*length*(1-i*.33))
          }
          ctx.closePath();ctx.fill();ctx.stroke()
        }
        ctx.fillStyle=cc;ctx.beginPath();ctx.arc(0,0,length*.19,0,Math.PI*2);ctx.fill();ctx.restore()
      }
      if(this.selection===t||rank){
        ctx.strokeStyle=t===this.selection?'#83f2da':'#fed575'
        ctx.lineWidth=t===this.selection?5:3
        ctx.strokeRect(x+2.5,y+2.5,ww-5,hh-5)
      }
      if(!t.task||rank){
        const cx=x+ww-16,cy=y+16
        ctx.fillStyle=rank?'#f5ce78':'#9b5231';ctx.beginPath();ctx.arc(cx,cy,15,0,Math.PI*2);ctx.fill()
        ctx.fillStyle=rank?'#211508':'white';ctx.font='bold 22px Segoe UI';ctx.fillText(rank||'?',cx,cy)
      }
    }
  }
  pickName(n){
    return button(n,()=>{$('boardText').value=n;$('boardMatches').replaceChildren()},'chip')
  }
  edit(l){
    this.editing=l
    $('fixTitle').textContent=l.at+'　核對物品'
    $('boardQty').value=l.quantity||1
    $('boardText').value=l.text||l.name||''
    $('boardChoices').replaceChildren(...l.suggestions.map(n=>this.pickName(n)))
    $('boardMatches').replaceChildren()
    $('boardFixWarning').hidden=true
    showDialog('boardFix')
    $('boardText').focus();$('boardText').select()
  }
  save(){
    const line=this.editing
    if(!line)return
    try{
      const text=$('boardText').value.trim()
      const changed=(line.text||line.name)!==text||!line.task
      const qty=validateQuantity($('boardQty').value)
      const item=changed?priceItem(text,this.market,this.league):line
      if(!item.task)throw Error('請選擇名稱或貼上物品文字。')
      if(!this.lines.includes(line)){this.lines.push(line);this.lines.sort(bySpot)}
      Object.assign(line,item,{quantity:item.type==='通貨'?qty:1,text,certain:true})
      $('boardFix').close()
      this.editing=null
      this.selection=line
      this.followTop=false
      if(!native||!changed)this.update()
      else if(this.queue.running||['查詢完成','請先核對物品名稱。'].includes(this.queue.message))this.run(false,true)
      else{this.queue.message='已核對 · 按「繼續查價」取得報價。';this.update()}
    }catch(e){setText($('boardFixWarning'),e.message)}
  }
  bindCrop(){
    $('boardReframe').onclick=()=>this.crop()
    $('boardWhole').onclick=()=>{
      if(!this.source)return
      this.corner=null;this.rect={x:0,y:0,w:this.source.width,h:this.source.height};this.drawCrop()
    }
    $('boardBack').onclick=()=>{
      if(this.grid){
        $('boardCropBox').hidden=true;$('boardBody').hidden=false
        this.notice('');this.update()
      }else this.reset()
    }
    const canvas=$('boardCrop')
    const select=pt=>{
      const a=this.corner
      this.rect={x:Math.min(a.x,pt.x),y:Math.min(a.y,pt.y),w:Math.abs(a.x-pt.x),h:Math.abs(a.y-pt.y)}
      this.drawCrop()
    }
    const snap=()=>{
      if(!this.rect||this.corner)return
      try{
        const g=cropGrid(this.pixels,this.rect,Number($('boardCols').value),Number($('boardRows').value))
        this.rect={x:g.x,y:g.y,w:g.dx*g.cols,h:g.dy*g.rows,grid:g}
        this.drawCrop()
      }catch{ /* 尚未框完整時可繼續調整，按下辨識才顯示錯誤。 */ }
    }
    canvas.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      const p=getPoint(canvas,e)
      this.finish=!!this.corner
      if(!this.corner)this.corner=p
      this.pointer=e.pointerId
      canvas.setPointerCapture(e.pointerId);select(p)
    }
    canvas.onpointermove=e=>{if(this.corner&&this.pointer===e.pointerId)select(getPoint(canvas,e))}
    canvas.onpointerup=e=>{
      if(!this.corner||this.pointer!==e.pointerId)return
      select(getPoint(canvas,e))
      if(this.finish||this.rect.w>12&&this.rect.h>12)this.corner=null
      this.pointer=null
      snap()
    }
    canvas.onpointercancel=()=>{this.pointer=null;this.corner=null}
    $('boardCols').oninput=$('boardRows').oninput=()=>{
      if(this.rect)delete this.rect.grid
      this.drawCrop()
    }
    $('boardCols').onchange=$('boardRows').onchange=snap
    $('boardApply').onclick=()=>{
      try{
        if(!this.rect)throw Error('請先框選整個物品格。')
        const grid=this.rect.grid||cropGrid(this.pixels,this.rect,Number($('boardCols').value),Number($('boardRows').value))
        this.detect(grid)
      }catch(e){this.notice(e.message)}
    }
  }
  crop(suggested=null){
    if(!this.source)return
    this.queue.stop('已暫停')
    $('boardIntro').hidden=$('boardBody').hidden=true
    $('boardCropBox').hidden=false
    this.pointer=null;this.corner=null;this.rect=null
    const canvas=$('boardCrop')
    canvas.width=this.source.width;canvas.height=this.source.height
    const g=suggested||this.grid
    if(g){
      $('boardCols').value=g.cols;$('boardRows').value=g.rows
      this.rect={x:g.x,y:g.y,w:g.dx*g.cols,h:g.dy*g.rows,grid:{...g,manual:true}}
    }
    this.drawCrop()
    $('board').scrollTop=0
  }
  drawCrop(){
    if(!this.source)return
    const canvas=$('boardCrop')
    const ctx=canvas.getContext('2d')
    ctx.drawImage(this.source,0,0)
    if(!this.rect)return
    const {x,y,w,h}=this.rect
    ctx.fillStyle='rgba(10,7,3,.52)';ctx.fillRect(0,0,canvas.width,canvas.height)
    if(w*h>0)ctx.drawImage(this.source,x,y,w,h,x,y,w,h)
    ctx.strokeStyle='#8ef0ce';ctx.lineWidth=Math.max(2,canvas.width/560)
    ctx.strokeRect(x,y,Math.max(5,w),Math.max(5,h))
    const cols=Number($('boardCols').value),rows=Number($('boardRows').value)
    if(cols<1||rows<1||cols>16||rows>16)return
    ctx.lineWidth=Math.max(1,canvas.width/1200);ctx.strokeStyle='rgba(135,245,204,.6)'
    for(let i=1;i<cols;i++)ctx.strokeRect(x+w*i/cols,y,0,h)
    for(let i=1;i<rows;i++)ctx.strokeRect(x,y+h*i/rows,w,0)
  }
}
