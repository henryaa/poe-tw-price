import {$,button,check,copyText,drop,labeled,native,node,readSetting,send,showDialog,store,toast} from './ui.mjs'
import {allRows,analyze,describeStat,formatQueryBody,plan} from './analysis.mjs'
import {summarize,money} from './core.mjs'
import {stashExpression,dustRanking,recognizeLines} from './assist.mjs'

const poolNames={normal:'一般',amanamu:'阿姆那姆',ulaman:'烏拉曼',kurgal:'柯戈',abyss:'深淵珠寶',abyss_jewel:'深淵珠寶'}
const field=(id,type='text',placeholder='')=>{const el=node('input');el.id=id;el.type=type;el.placeholder=placeholder;return el}
export class Utilities{
  constructor(state,pick){
    this.state=state
    this.pick=pick
    this.body=$('utilityBody')
    this.serial=-10
    $('utility').onclose=()=>{
      if($('utility').open)return
      this.cancel()
      document.body.append($('toast'))
      this.body.replaceChildren();this.lastScan=null
    }
  }
  open(page='search'){
    const {game}=this.state()
    const tabs=[['search','倉庫搜尋'],['bookmarks','書籤'],[game===1?'dust':'ocr',game===1?'拆粉排行':'畫面辨識'],['commands','常用指令']]
    $('utilityTabs').replaceChildren()
    for(const [key,title] of tabs){
      const tab=button(title,()=>this.open(key))
      tab.setAttribute('aria-pressed',String(page===key))
      $('utilityTabs').append(tab)
    }
    this.cancel()
    this.body.replaceChildren()
    this[page]()
    showDialog('utility')
  }
  choose(text,query=false,hit){
    $('utility').close()
    this.pick(text,query,hit)
  }
  saved(){
    const items=readSetting('bookmarks'+this.state().game,[])
    return Array.isArray(items)?items.filter(x=>x&&typeof x.text==='string'&&typeof x.title==='string'):[]
  }
  save(title,text){
    if(!text.trim()||!title.trim()){toast('請填寫書籤名稱與搜尋字串。');return}
    const key='bookmarks'+this.state().game
    const books=this.saved().filter(x=>x.text!==text)
    if(books.length>=100){toast('書籤已滿，請先移除不需要的項目。');return}
    store(key,JSON.stringify([{title:title.trim().slice(0,48),text},...books]))
    this.open('bookmarks')
  }
  search(){
    const {market,sheet}=this.state()
    const input=node('textarea'), options=node('div','','pair'),result=node('textarea')
    input.id='terms';input.maxLength=500;input.placeholder='每行輸入一個名稱或詞綴，也可用逗號分隔。'
    result.id='expression';result.maxLength=500
    const mode=drop('combine',[['any','符合任一'],['all','全部符合'],['none','排除這些']],'any')
    const level=field('regexLevel','number','不限');level.min=1;level.max=100
    const counter=node('small'),buttons=node('div','','flex')
    const update=()=>{
      const n=Array.from(result.value).length
      counter.textContent=n+' 字元'+(n>50?' · 字串較長，請確認遊戲搜尋欄是否完整貼上。':'')
    }
    const build=()=>{
      try{result.value=stashExpression(input.value,mode.value,level.value,market.mod);update()}
      catch(e){result.value='';counter.textContent=e.message}
    }
    input.oninput=mode.onchange=level.oninput=build
    result.oninput=update
    options.append(labeled('條件組合',mode),labeled('最低物品等級',level))
    const picks=node('div','','quickPicks')
    const add=text=>{
      if(input.value.split('\n').includes(text))return
      input.value+=(input.value?'\n':'')+text;build()
    }
    if(sheet){
      const names=[sheet.base,sheet.unique?sheet.name:'']
      const rows=sheet.simple?sheet.mods:allRows(sheet).filter(x=>x.tag!=='pseudo'&&x.tag!=='property')
      for(const r of rows){
        const label=(r.text||describeStat(r)).replace(/[+\d.#%]+/g,'').trim()
        if(label&&label.length<=22)names.push(label)
      }
      for(const name of [...new Set(names.filter(Boolean))].slice(0,14))picks.append(button('+ '+name,()=>add(name),'chip'))
    }
    const title=field('bookmarkName','text','例如　高等底材');title.maxLength=48
    buttons.append(button('複製字串',()=>{if(result.value)copyText(result.value)},'primary'),
      button('存成書籤',()=>this.save(title.value,result.value),'secondary'))
    this.body.append(labeled('搜尋關鍵字',input),picks,options,labeled('遊戲搜尋字串 · 可直接編輯正則式',result),counter,labeled('書籤名稱',title),buttons)
    build()
  }
  bookmarks(){
    const books=this.saved(),{game}=this.state()
    this.body.append(node('p','PoE '+game+' · 書籤只儲存在這台裝置。先複製，再貼到遊戲的搜尋欄。'))
    if(!books.length)this.body.append(button('尚無書籤，前往建立',()=>this.open('search'),'secondary'))
    for(const [index,book] of books.entries()){
      const row=node('div','','bookRow'),text=node('div')
      text.append(node('strong',book.title),node('code',book.text))
      row.append(text,button('複製',()=>copyText(book.text),'chip'),button('移除',()=>{
        const next=books.filter((_,i)=>i!==index)
        store('bookmarks'+game,JSON.stringify(next))
        this.open('bookmarks')
      },'link'))
      this.body.append(row)
    }
  }
  commands(){
    const rows=[['回到藏身處','/hideout'],['查看剩餘怪物','/remaining'],['查看遊玩時數','/played'],['查看死亡次數','/deaths'],['查看角色年齡','/age']]
    this.body.append(node('p','點擊後只複製指令。回到遊戲聊天欄自行貼上與確認。'))
    for(const [title,cmd] of rows){
      const el=node('div','','bookRow')
      el.append(node('span',title),node('code',cmd),button('複製',()=>copyText(cmd),'chip'))
      this.body.append(el)
    }
  }
  dust(){
    const {market}=this.state()
    const level=field('dustLevel','number'),quality=field('dustQuality','number')
    level.value='84';quality.value='0';level.min='1';level.max='100';quality.min='0';quality.max='100'
    const find=field('dustFind','search','搜尋傳奇或底材')
    const controls=node('div','','pair'),summary=node('p'),list=node('div','','dustList')
    controls.append(labeled('物品等級',level),labeled('品質 %',quality))
    this.body.append(controls,find,summary,list)
    let rows=[]
    const draw=()=>{
      const match=rows.filter(r=>(r.name+r.base).includes(find.value.trim()))
      list.replaceChildren()
      summary.textContent='共 '+match.length+' 件 · 顯示前 100 件。依粉塵量排序，不計勢力與汙染加成。'
      for(const row of match.slice(0,100)){
        const el=node('div','','bookRow')
        el.append(node('span',row.name+' · '+row.base),node('strong',row.dust.toLocaleString()),button('查價',()=>this.choose(row.name,true),'chip'))
        list.append(el)
      }
    }
    const update=()=>{
      try{rows=dustRanking(market.mod,Number(level.value),Number(quality.value));draw()}
      catch(e){summary.textContent=e.message;list.replaceChildren()}
    }
    find.oninput=draw;level.oninput=quality.oninput=update
    update()
  }
  ocr(){
    const {prefs}=this.state()
    this.body.append(node('p',native?'遊戲中按 '+(prefs.scan||'已停用的辨識熱鍵')+'，一次辨識靈魂之井或符文塑形。截圖只在本機記憶體處理，不會上傳。':'桌面版可辨識遊戲畫面。這裡可輸入三組揭露文字，或每行一項符文塑形獎勵。'))
    if(native){
      const tools=node('div','','flex')
      tools.append(button('選擇截圖',()=>send({action:'readImage'}),'chip'),
        button('框選遊戲區域',()=>send({action:'selectRegion'}),'chip'))
      this.body.append(tools)
    }
    const lines=node('textarea')
    lines.placeholder='貼上三組選項，每組中間空一行。符文塑形請用「1x 遠古控制符文」格式。'
    lines.id='ocrText';lines.maxLength=6000
    const output=node('div','','recognition')
    const match=()=>{
      let y=0
      const input=[]
      for(const text of lines.value.split(/\r?\n/)){
        y+=text.trim()?24:48
        if(text.trim())input.push({text:text.trim(),x:0,y,w:300,h:20})
      }
      this.drawOcr(output,{lines:input})
    }
    this.body.append(output,lines,button('比對貼上的文字',match,'secondary'))
    if(this.lastScan)this.drawOcr(output,this.lastScan)
  }
  drawOcr(output,msg){
    this.cancel()
    output.replaceChildren()
    if(msg.error){output.append(node('div',msg.error,'warning'));return}
    const {market,sheet}=this.state()
    const result=recognizeLines(msg.lines||[],market,sheet?.item)
    if(result.type==='none'){output.append(node('div',result.message,'warning'));return}
    if(result.type==='well'){
      output.append(node('h3','靈魂之井 · '+(result.exact?'依目前底材推定':'依辨識文字推定')))
      for(const [i,g] of result.groups.entries()){
        const card=node('div','','choiceCard')
        card.append(node('strong','選項 '+(i+1)+'　'+g.tier+(g.partial?' · 可能漏字':'')),node('p',g.text))
        card.append(node('small',g.pools.map(k=>poolNames[k]||'特殊').join('、')+'　'+g.ranges))
        output.append(card)
      }
    }else{
      output.append(node('h3','符文塑形 · '+result.hits.length+' 個可查項目'))
      output.append(node('p','只列能對應物品的項目。查整批時略過模糊辨識，逐件使用台服前一批報價。'))
      const work=[]
      const run=button('查整批',()=>{
        if(this.queue){this.cancel();return}
        const {league}=this.state()
        this.queue={work:work.slice(),league,run,count:0}
        this.next()
      },'chip')
      if(native)output.append(run)
      for(const hit of result.hits){
        const el=node('div','','bookRow')
        const text=node('span',hit.name+(hit.fuzzy?'（推定）':''))
        const s=analyze(hit.name,market,{hit})
        if(s.gem&&s.level)text.append(node('small','　等級 '+s.level))
        const label=node('small','')
        text.append(label)
        if(!hit.fuzzy)work.push({s,label})
        el.append(text,node('small','× '+hit.quantity),button('查價',()=>this.choose(hit.name,true,hit),'chip'))
        output.append(el)
      }
      run.disabled=!work.length
    }
  }
  cancel(){
    clearTimeout(this.timer)
    if(this.queue){
      this.queue.run.textContent='重新查整批'
      if(this.queue.current)this.queue.current.label.textContent='　已取消'
    }
    this.queue=null
  }
  next(){
    const q=this.queue
    if(!q||!$('utility').open)return
    if(!q.work.length){
      q.run.textContent='完成 '+q.count+' 筆 · 再查一次'
      this.queue=null
      return
    }
    q.current=q.work.shift()
    q.run.textContent='取消 · 尚餘 '+(q.work.length+1)+' 件'
    const {s,label}=q.current
    label.textContent='　查詢中…'
    try{
      const job=plan(s,q.league,{level:s.level||'',status:s.bulk?'online':'available',currency:s.bulk?'':'all'})
      q.id=--this.serial
      send({action:'price',id:q.id,game:2,league:q.league,op:job.op,body:JSON.stringify(formatQueryBody(job))})
    }catch(e){this.cancel();label.textContent='　'+e.message}
  }
  accept(msg){
    const q=this.queue
    if(!q||msg.id!==q.id||!q.current||!$('utility').open)return
    const {s,label}=q.current
    if(msg.error){
      this.cancel()
      label.textContent='　'+(msg.retry?'請等 '+msg.retry+' 秒後再試。':msg.error)
      return
    }
    const groups=summarize(msg.rows)
    const g=groups[0]
    const coin=g&&(money[g.currency]||this.state().db.currencies.get(g.currency)||g.currency)
    label.textContent=g?'　約 '+Number((s.stack*g.median).toPrecision(5))+' '+coin+'（'+g.listings.length+' 位）':'　查無報價'
    q.current=null
    q.count++
    if(q.work.length)this.timer=setTimeout(()=>this.next(),s.bulk?4500:3100)
    else this.next()
  }
  scan(msg){
    if(this.state().game!==2){toast('畫面辨識適用於二代，請先切換到 PoE 2。');return}
    this.lastScan=msg
    this.open('ocr')
  }
}
