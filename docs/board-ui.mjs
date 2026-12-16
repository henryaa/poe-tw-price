import {$,button,choices,go,native,node,send,setText,showDialog,toast} from './ui.mjs'
import {publicLink} from './analysis.mjs'
import {cropGrid,recognitionIndex,scanBoard} from './board-vision.mjs'
import {ScanQueue,measureCoins,spotName,priceItem,labelCoin,ratesFor,lineFor,rankings,currentRates,uniqueTasks,validateQuantity} from './board.mjs'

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
    return canvas
  }finally{bitmap.close()}
}
function getPoint(canvas,e){
  const rect=canvas.getBoundingClientRect()
  return {x:Math.round(Math.min(1,Math.max(0,(e.clientX-rect.x)/rect.width))*canvas.width),
          y:Math.round(Math.min(1,Math.max(0,(e.clientY-rect.y)/rect.height))*canvas.height)}
}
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
  [9,3,2,1,'獵首',6.5,'divine'],[2,4,1,1,'復興之兆',5,'chaos'],[4,5,2,2,'希塞格之爪',1,'divine']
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
      this.reset()
      if(!native&&location.hash==='#board')history.replaceState(history.state,'',location.pathname+location.search)
    }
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
    choices($('boardUnit'),measureCoins,'divine')
    for(const k of ['boardSort','boardScope','boardUnit'])$(k).onchange=()=>{this.update();$('boardList').scrollTop=0}
    $('boardRateApply').onclick=()=>{
      const rates={}
      for(const [k,id] of [['divine','rateDivine'],['chaos','rateChaos']]){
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
  reset(){
    this.epoch++
    this.queue.stop()
    this.source=null;this.pixels=null;this.grid=null;this.lines=[]
    this.selection=null;this.editing=null;this.example=false;this.demoCache=null
    this.manual={};this.followTop=true
    $('boardCols').value='12';$('boardRows').value='10'
    $('boardRates').open=false
    $('rateDivine').value=$('rateChaos').value=''
    $('boardNotice').hidden=$('boardBody').hidden=$('boardCropBox').hidden=true
    $('boardIntro').hidden=false
    $('boardTry').disabled=false
    $('boardText').value=''
    for(const id of ['boardList','boardPicked','boardMatches','boardChoices'])$(id).replaceChildren()
    for(const c of [$('boardCrop'),$('boardMap')])c.width=c.height=1
  }
  get cache(){return this.example?this.demoCache:this.queue.cache}
  notice(text){setText($('boardNotice'),text)}
  open(msg){
    const {game,market,league,prefs}=this.state()
    if(game!==2||!market){toast('整頁掃價請先選擇 PoE 2。');return}
    try{ratesFor(league)}catch(e){toast(e.message);return}
    this.reset()
    this.market=market;this.league=league
    $('boardLeague').textContent='PoE 2 · '+league
    $('boardHow').textContent=native?
      (prefs.board?'在商店或祭祀畫面按 '+prefs.board+'。':'整頁熱鍵已停用，可到設定重新指定。')+'也能選擇或貼上截圖。辨識後會依序查詢台服掛單。':
      '選擇或貼上 PoE 2 商店、祭祀截圖。網頁版能辨識位置並逐件前往交易站，整頁自動取價請用 Windows 版。'
    showDialog('board')
    $('board').scrollTop=0
    if(msg?.error)this.notice(msg.error)
    else if(msg?.data){
      try{this.load(decode(msg.data))}catch(e){this.notice(e.message)}
    }
  }
  async load(file){
    this.reset()
    const ticket=this.epoch
    this.notice('正在本機辨識物品格…')
    $('boardTry').disabled=true
    try{
      const [source,index]=await Promise.all([snapshot(file),library()])
      if(ticket!==this.epoch||!$('board').open)return
      this.source=source
      this.pixels=source.getContext('2d').getImageData(0,0,source.width,source.height)
      this.index=index
      this.detect()
    }catch(e){
      if(ticket!==this.epoch)return
      this.notice(e.message||'無法辨識，請換用完整的物品格畫面。')
      $('boardTry').disabled=false
    }
  }
  detect(manual){
    const result=scanBoard(this.pixels,this.index,manual)
    if(!result||!result.items.length){
      this.notice(result?'框內沒有可辨識的物品。':'沒有找到可靠的格線。請框選物品格，確認欄數與列數。')
      this.crop()
      return
    }
    this.grid=result.grid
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
      if(rowInfo.task)this.demoCache.set(rowInfo.task.key,{prices:[{price,coin,count:5}],time:Date.now()})
      return rowInfo
    })
    this.manual={divine:100,chaos:5}
    $('rateDivine').value='100';$('rateChaos').value='5'
    this.present()
  }
  present(){
    $('boardIntro').hidden=$('boardCropBox').hidden=true
    $('boardBody').hidden=false
    $('boardReframe').hidden=this.example
    $('boardRun').hidden=!native||this.example
    $('boardList').scrollTop=0;$('board').scrollTop=0
    if(native&&!this.example)this.run()
    else this.update()
  }
  run(force=false,keep=false){
    if(this.example||!native||!this.lines.length)return
    if(!this.league||this.league!==this.state().league||this.market!==this.state().market){
      this.queue.stop('聯盟已變動，請重新掃描。');this.update();return
    }
    this.queue.start(uniqueTasks(this.lines,this.league),this.state().prefs.buffer,force,keep)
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
  update(tick=false){
    if(!$('board').open||$('boardBody').hidden||!this.grid)return
    if(tick){$('boardStatus').textContent=(this.queue.total-this.queue.remaining)+' / '+this.queue.total+'　'+this.queue.message;return}
    const {cache,league,manual,lines,queue}=this
    const total=$('boardScope').value==='total',mode=$('boardSort').value,unit=$('boardUnit').value
    this.results=rankings(lines,cache,league,{total,unit,mode,manual})
    const offered=this.results.filter(r=>r.quote).length,unknown=lines.filter(l=>!l.task).length
    const absent=this.results.filter(r=>r.group===4&&r.entry&&!r.entry.error).length
    $('boardCount').textContent=lines.length+' 個位置 · '+(native||this.example?'有價 '+offered+' · ':'')+'待核 '+unknown+(absent?' · 無掛單 '+absent:'')
    const rates=currentRates(cache,league,manual)
    const notes=[['divine','神聖'],['chaos','混沌']].map(([k,t])=>t+' '+(rates.has(k)?number(rates.get(k)):'—'))
    $('boardRateNote').textContent=this.example?'示範匯率 · 可試算':rates.size===1?'暫無匯率 · 依原幣分組':(Object.keys(manual).length?'含手填 · ':'')+notes.join(' ／ ')+' 崇高'
    $('boardRates').hidden=!native&&!this.example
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
      '台服首批掛單，每位賣家取最低單價後算中位數。'+(total?'整疊依核對的數量計算，預設 1 件。':'預設單件價，不含金幣或貢品。')+' 同一條件快取 2 分鐘。':'Windows 版可自動查整頁掛單並排序。圖示只能辨識外觀，請核對原件。'
    const list=$('boardList'),pos=list.scrollTop
    const focus=list.contains(document.activeElement)?document.activeElement.dataset.spot:null
    const active=this.results.find(r=>r.line===this.selection)
    if(this.followTop||!active)this.selection=this.results[0]?.line
    this.ranks=new Map()
    let rank=0,last=''
    const nodes=[]
    for(const r of this.results){
      const {line:l,quote:q,entry}=r
      const section=mode==='position'?'原始位置':!native&&!this.example?l.task?'已辨識':'待核對':
        heading[r.group]+([1,3].includes(r.group)?' · '+labelCoin(q.unit,this.market.db):'')
      if(section!==last){
        nodes.push(node('h4',section,'boardGroup'));last=section;rank=0
      }
      const b=button('',()=>this.select(l),'boardLine')
      b.dataset.spot=l.at;b.setAttribute('aria-pressed',String(this.selection===l))
      const place=node('span',l.at,'boardPlace')
      if(q&&mode!=='position'){
        rank++
        if(rank<=3&&r.group<=1){
          this.ranks.set(l.at,rank)
          b.classList.add('topRank')
          place.title=labelCoin(q.unit,this.market.db)+'組第 '+rank+' 名'
        }
      }
      const description=node('span','','boardWhat')
      const guess=l.suggestions[0]
      const title=l.name||(!guess?'無法確認':'可能是'+guess)
      description.append(node('strong',title+(l.quantity>1?' ×'+l.quantity:'')))
      const prices=node('span','','boardValue')
      if(q){
        const currency=labelCoin(q.unit,this.market.db)
        prices.append(node('strong',(q.estimated?'≈ ':'')+number(q.amount)+' '+currency))
        prices.append(node('small',q.estimated?number(q.native)+' '+labelCoin(q.coin,this.market.db):q.count<3&&q.count>0?'樣本少':''))
      }else{
        const note=!l.task?'核對名稱':entry?.error?'查詢失敗':entry?'無掛單':!native?'前往查價':
          l.task===queue.current?.task?'查詢中…':queue.running?'排隊中':'尚無報價'
        prices.append(node('small',note))
      }
      description.append(node('small',[l.type,q?.count?q.count+' 位賣家':l.suggestions.length>1&&!l.name?'候選 '+l.suggestions.length+' 項':''].filter(Boolean).join(' · ')))
      b.append(place,description,prices)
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
    const {quote:q,entry}=this.results.find(r=>r.line===l)
    const caption=node('div','','boardKicker')
    caption.append(node('strong',l.at+'　'+(l.name||'待核對外觀')))
    const actions=node('div','','flex')
    if(!this.example)actions.append(button('核對／補詞綴',()=>this.edit(l),'chip'))
    if(l.task)actions.append(button('交易站 ↗',()=>{
      const link=publicLink(l.task.job)
      if(link.length>18500){this.notice('交易連結過長，請改用一般物品查價。');return}
      go(link)
    },'chip'))
    const value=q?number(q.price)+' '+labelCoin(q.coin,this.market.db)+'／件 · '+countUnits(q):entry?.error||
      (!l.task?'外觀不明或同圖多名，請選擇名稱或貼上物品。':entry?'這批沒有可比較的掛單。':native?this.queue.running?'正在等候台服報價。':'按「繼續查價」取得報價。':'可開啟台服搜尋這件物品。')
    const hint=l.type==='底材'?'只有底材參考價，無法從圖示看到隨機詞綴。':l.type==='傳奇'?'傳奇同名行情，數值與版本請核對原件。':l.type==='通貨'?'數量 '+l.quantity+' 件。若有堆疊，請核對數量。':l.type==='含詞綴'?'已採用貼上物品的預設查價條件。':''
    if(this.example){
      actions.replaceChildren(node('small','範例位置 · '+(l.col+1)+' 欄 '+(l.row+1)+' 列'))
    }
    box.append(caption,node('p',value),actions)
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
    }
    canvas.onpointercancel=()=>{this.pointer=null;this.corner=null}
    $('boardCols').oninput=$('boardRows').oninput=()=>this.drawCrop()
    $('boardApply').onclick=()=>{
      try{
        if(!this.rect)throw Error('請先框選整個物品格。')
        const grid=cropGrid(this.pixels,this.rect,Number($('boardCols').value),Number($('boardRows').value))
        this.detect(grid)
      }catch(e){this.notice(e.message)}
    }
  }
  crop(){
    if(!this.source)return
    this.queue.stop('已暫停')
    $('boardIntro').hidden=$('boardBody').hidden=true
    $('boardCropBox').hidden=false
    this.pointer=null;this.corner=null;this.rect=null
    const canvas=$('boardCrop')
    canvas.width=this.source.width;canvas.height=this.source.height
    const g=this.grid
    if(g){
      $('boardCols').value=g.cols;$('boardRows').value=g.rows
      this.rect={x:g.x,y:g.y,w:g.dx*g.cols,h:g.dy*g.rows}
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
