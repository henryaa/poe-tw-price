import {exchangeBook,exchangeNote,periodLabel} from './exchange.mjs'
import {priced,unitRate} from './market-tools.mjs'
import {shortCoin} from './board.mjs'
import {international} from './realm.mjs'
import {english} from './locale.mjs'
import {$,button,check,copyText,drop,labeled,native,node,readSetting,send,showDialog,store,toast} from './ui.mjs'
import {allRows,analyze,describeStat,formatQueryBody,plan} from './analysis.mjs'
import {Atlas} from './atlas-ui.mjs'
import {recipe,favoriteLimit} from './atlas.mjs'
import {scaleOptions} from './value-ui.mjs'
import {Reference} from './reference.mjs'
import {summarize,money} from './core.mjs'
import {stashExpression,dustRanking,recognizeLines,scanLabels} from './assist.mjs'

const poolNames={normal:'一般',amanamu:'阿姆那姆',ulaman:'烏拉曼',kurgal:'柯戈',abyss:'深淵珠寶',abyss_jewel:'深淵珠寶'}
const field=(id,type='text',placeholder='')=>{const el=node('input');el.id=id;el.type=type;el.placeholder=placeholder;return el}
// 只加入遊戲物品文字中連續出現的片段，沿用使用者選擇的符合／排除模式。
const seasonPicks=[
  ['賽季裝備','熔爐標記 高階熔爐標記 完美熔爐標記 升階熔爐標記 鮮血標記 科馬凱 艾爾德拉 瑞瑟瓦 瑟薇拉 腐化之血 鮮血新星 流血傷害',
    'Forgemark|Greater Forgemark|Perfect Forgemark|Upgrading Forgemark|Bloodmarked|Komaki|Eldra|Rithva|Sevira|Corrupted Blood|Blood Nova|Bleeding'],
  ['換界石','物品稀有度 群大小 怪物稀有度 換界石掉落機率 額外投射物 時空鎖鏈 元素要害 衰弱 最大抗性 更少生命和能量護盾恢復率 感電地面 冰緩地面',
    'Item Rarity|Pack Size|Monster Rarity|Waystone Drop Chance|additional Projectiles|Temporal Chains|Elemental Weakness|Enfeeble|maximum Player Resistances|less Recovery|Shocked Ground|Chilled Ground'],
  ['碑牌','裂痕 祭祀神壇 譫妄 深淵 探險 瓦爾烽塔 照耀區域 精髓 保險箱 神殿 稀有怪物 物品數量 物品稀有度 怪物群大小 怪物稀有度 魔法怪物 金幣數量 經驗量 怪物的效用 換界石數量 稀有箱子 召喚法陣 阿茲莫里魂靈 盜賊流亡者 變動詞綴 地圖頭目 巢裔之血 胎贈 維里西姆 符文怪物 幻像斷片 裂鏡碎片 貢禮 重骰 預兆 無盡深淵 褻瀆通貨 額外水晶',
    'Breach|Ritual|Delirium|Abyss|Expedition|Vaal Beacon|Irradiated|Essence|Strongbox|Shrine|Rare Monsters|Quantity of Items|Rarity of Items|Pack Size|Monster Rarity|Magic Monsters|Gold|Experience|Monster Effectiveness|Waystones|Rare Chest|Summoning Circle|Azmeri Spirit|Rogue Exile|random Modifier|Map Boss|Verisium|Runic Monster|Simulacrum Splinter|Tribute|Reroll|Omen|Desecrated Currency|extra Crystal']
]
function seasonPanel(add,sheet,useEnglish){
  const box=node('details','','seasonPicks'),list=node('div','','quickPicks')
  const show=key=>{
    const [,zh,en]=seasonPicks[key]
    list.replaceChildren(...(useEnglish?en.split('|'):zh.split(' ')).map(word=>button(word,()=>add(word),'chip')))
  }
  const choice=drop('seasonGroup',seasonPicks.map(([title],i)=>[String(i),title]),sheet?.waystone?'1':sheet?.tablet?'2':'0',show)
  choice.setAttribute('aria-label','關鍵字分類')
  list.setAttribute('translate','no')
  box.append(node('summary','賽季與地圖關鍵字'),choice,list)
  show(choice.value)
  return box
}
export class Utilities{
  constructor(state,pick){
    this.state=state
    this.pick=pick
    this.body=$('utilityBody')
    this.serial=-10
    this.bookId=700000000
    this.atlas=new Atlas(state,key=>this.open(key))
    this.reference=new Reference(state)
    $('utility').onclose=()=>{
      if($('utility').open)return
      this.cancel()
      document.body.append($('toast'))
      this.body.replaceChildren();this.lastScan=null
    }
  }
  open(page='search'){
    const {game}=this.state()
    const tabs=[['search','倉庫搜尋'],['bookmarks','書籤'],[game===1?'dust':'ocr',game===1?'拆粉排行':'畫面辨識'],['referenceTab','速查圖'],['commands','常用指令']]
    if(game===2){
      tabs.unshift(['quick','捷徑'])
      if(!international)tabs.push(['valueScale','價位顯示'])
    }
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
    $('utility').scrollTop=0
  }
  quick(){
    const find=field('quickFind','search','搜尋功能、書籤或追價名稱')
    find.setAttribute('aria-label','搜尋功能、書籤或追價名稱');find.maxLength=100
    find.autocomplete='off'
    const list=node('div','','quickItems')
    const {prefs}=this.state()
    const leave=run=>()=>{$('utility').close();run()}
    const options=[
      ['章節助手','路線 · 頭目 · 傳送點',leave(()=>this.journey.open()),prefs.journey],
      ['計時器','分段 · 碼表 · 倒數',leave(()=>this.journey.open('time')),prefs.split],
      ['流派計畫','選擇寶石與角色等級',leave(()=>this.journey.open('plan'))],
      ['換裝驗算','現裝 · 靈鑑 · PoB 2',leave(()=>$('compareGear').click())],
      ['裝備追價',international?'儲存條件與官網搜尋':'查目前行情與定位購買',leave(()=>this.watch.show())],
      ...(!international?[['做裝教學','天工 · 選詞、保詞、成本與補救',leave(()=>this.craftingLesson())]]:[]),
      ['整頁掃價','商店 · 祭祀 · 價格排序',leave(()=>$('openBoard').click()),prefs.board],
      ['畫面辨識','靈魂之井 · 符文塑形',()=>this.open('ocr'),prefs.scan],
      ['倉庫搜尋','產生正則與儲存關鍵字',()=>this.open('search')],
      ['管理書籤','地圖詞綴檢查',()=>this.open('bookmarks')],
      ['速查圖','匯入及釘選圖片',()=>this.open('referenceTab')],
      ['常用指令','複製聊天指令',()=>this.open('commands')],
      ['編年史登入','更新公開角色',leave(()=>$('dbLogin').click())],
      ['設定','快捷鍵 · 外觀 · 更新',leave(()=>$('prefs').click())],
      ...this.atlas.books.map(b=>[b.title,'複製書籤　'+(b.folder||'未分類'),()=>copyText(b.text)]),
      ...this.watch.rows.filter(w=>w.game===2).map(w=>[w.title,'追價　'+w.league,leave(()=>{
        this.watch.show()
        const card=Array.from(document.querySelectorAll('.watchCard')).find(c=>c.dataset.key===w.key)
        if(card){card.scrollIntoView({block:'center'});card.classList.add('fromQuick')}
      })])
    ].filter(([name])=>!international||!['整頁掃價','編年史登入'].includes(name))
    let selected=0
    const highlight=at=>{
      const buttons=[...list.querySelectorAll('button')]
      if(!buttons.length)return
      selected=(at+buttons.length)%buttons.length
      for(const [i,b] of buttons.entries())b.setAttribute('aria-current',String(i===selected))
      buttons[selected].scrollIntoView({block:'nearest'})
    }
    const draw=()=>{
      const q=find.value.toLowerCase().trim()
      list.replaceChildren()
      for(const [title,hint,run,shortcut] of options){
        if(q&&!(title+' '+hint+' '+(shortcut||'')).toLowerCase().includes(q))continue
        const b=button('',run,'quickOption')
        b.append(node('strong',title),node('small',hint))
        if(shortcut&&native)b.append(node('kbd',shortcut))
        list.append(b)
      }
      if(!list.childElementCount)list.append(node('small','找不到符合的功能。'))
      highlight(0)
    }
    find.oninput=draw
    find.onkeydown=e=>{
      if(e.isComposing)return
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();highlight(selected+(e.key==='ArrowDown'?1:-1))}
      if(e.key==='Enter'){e.preventDefault();list.querySelector('[aria-current=true]')?.click()}
    }
    this.body.append(find,node('small','↑ ↓ 選擇　·　Enter 開啟　·　Esc 關閉'),list)
    draw()
    requestAnimationFrame(()=>{if(find.isConnected&&$('utility').open)find.focus({preventScroll:true})})
  }
  region(saved){
    this.savedRegion=saved
    const label=$('clearArea')
    if(label)label.hidden=!saved
  }
  choose(text,query=false,hit){
    $('utility').close()
    this.pick(text,query,hit)
  }
  valueScale(){scaleOptions(this.body,this.state().game)}
  search(){
    const {market,sheet,currentText}=this.state()
    const input=node('textarea'), options=node('div','','pair'),result=node('textarea')
    input.id='terms';input.maxLength=500;input.placeholder='每行輸入一個名稱或詞綴，也可用逗號分隔。'
    result.id='expression';result.maxLength=500
    const mode=drop('combine',[['any','符合任一'],['all','全部符合'],['none','排除這些']],'any')
    const level=field('regexLevel','number','不限');level.min=1;level.max=100
    const counter=node('small'),buttons=node('div','','flex')
    const title=field('bookmarkName','text','例如　高等底材');title.maxLength=48
    const folder=field('bookmarkFolder','text','未分類');folder.maxLength=24
    const books=this.atlas.books,favorites=books.filter(b=>b.favorite),draft=this.atlas.drafts(books)
    const current=()=>({terms:input.value,mode:mode.value,level:level.value,text:result.value,title:title.value,folder:folder.value})
    const remember=()=>{
      draft.drafts.set(draft.selected,current())
      this.atlas.remember(draft)
    }
    const update=()=>{
      const n=Array.from(result.value).length
      counter.textContent=n+' 字元'+(n>50?' · 字串較長，請確認遊戲搜尋欄是否完整貼上。':'')
    }
    const build=()=>{
      try{result.value=stashExpression(input.value,mode.value,level.value,market.mod);update()}
      catch(e){result.value='';counter.textContent=e.message}
      remember()
    }
    input.oninput=mode.onchange=level.oninput=build
    result.oninput=()=>{update();remember()}
    title.oninput=folder.oninput=remember
    options.append(labeled('條件組合',mode),labeled('最低物品等級',level))
    const picks=node('div','','quickPicks')
    const add=text=>{
      if(input.value.split('\n').includes(text))return
      const next=input.value+(input.value?'\n':'')+text
      if(next.length>input.maxLength){toast('搜尋關鍵字限 500 字。');return}
      input.value=next;build()
    }
    if(sheet){
      const names=[sheet.base,sheet.unique?sheet.name:'']
      const rows=sheet.simple?sheet.mods:[...sheet.supplement||[],...allRows(sheet).filter(x=>x.tag!=='pseudo'&&x.tag!=='property')]
      for(const r of rows){
        const label=(r.text||describeStat(r)).replace(/[+\d.#%]+/g,'').trim()
        if(label&&label.length<=22)names.push(label)
      }
      for(const name of [...new Set(names.filter(Boolean))].slice(0,14))picks.append(button('+ '+name,()=>add(name),'chip'))
    }
    const presets=node('div','','presetBar')
    const select=drop('regexPreset',[['','新方案草稿'],...books.map(b=>[b.text,
      (b.favorite?'★ ':'')+(b.folder?b.folder+' ／ ':'')+b.title])],draft.selected,key=>load(key))
    const save=button('更新方案',()=>this.atlas.save({...current(),recipe:current(),
      favorite:books.find(b=>b.text===draft.selected)?.favorite},draft.selected,true),'secondary')
    const load=key=>{
      draft.selected=select.value=key
      const book=books.find(b=>b.text===key)
      const d=draft.drafts.get(key)||{...book,...recipe(book?.recipe)}
      input.value=d.terms;mode.value=d.mode;level.value=d.level
      title.value=d.title||'';folder.value=d.folder||'';result.value=d.text||''
      save.hidden=!key
      for(const btn of presets.children)btn.setAttribute('aria-pressed',String(btn.value===key))
      this.atlas.remember(draft);update()
    }
    for(const b of favorites){
      const btn=button(b.title,()=>load(b.text),'chip')
      btn.value=b.text;btn.title=[b.folder,b.text].filter(Boolean).join(' ／ ')
      btn.setAttribute('translate','no')
      presets.append(btn)
    }
    const summary=node('div','','presetSummary')
    summary.append(labeled('切換方案',select),node('small','常用方案 · '+favorites.length+' / '+favoriteLimit))
    const info=node('div','','pair')
    info.append(labeled('書籤名稱',title),labeled('資料夾',folder))
    buttons.append(button('複製字串',()=>{if(result.value)copyText(result.value)},'primary'),
      save,button('存成書籤',()=>this.atlas.save({...current(),recipe:current()},'',true),'secondary'),
      button('存為常用方案',()=>this.atlas.save({...current(),recipe:current(),favorite:true},'',true),'chip'))
    this.body.append(summary,presets,node('small','各方案會自動記住草稿。書籤內可管理常用、資料夾與分享碼。'),
      labeled('搜尋關鍵字',input),picks)
    if(market.game===2)this.body.append(seasonPanel(add,sheet,international&&(currentText?/^Rarity\s*:/mi.test(currentText):english)))
    this.body.append(options,labeled('遊戲搜尋字串 · 可直接編輯正則式',result),counter,info,buttons)
    load(draft.selected)
  }
  bookmarks(){this.atlas.library(this.body)}
  referenceTab(){this.reference.show(this.body)}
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
      const clear=button('清除已記住的區域',()=>send({action:'clearRegion'}),'chip')
      clear.id='clearArea';clear.hidden=!this.savedRegion
      tools.append(clear)
      this.body.append(tools,
        check('本次執行記住框選範圍',prefs.reuseRegion,v=>{
          const cb=$('flag-reuseRegion')
          if(cb.checked!==v)cb.click()
          if(!v)this.region(false)
        }),
        check('按辨識熱鍵後查整批明確的符文報價，僅本次執行',this.scanBatch===true,v=>{this.scanBatch=v}))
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
    let updateMarks=()=>{}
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
      output.append(node('p',international?'國際服請逐件開啟官網查價。':'整批略過推定品項。成交優先時，沒有可靠成交才查同聯盟掛單。缺匯率時保留原幣。'))
      const clearPrices=()=>{
        this.cancel()
        summary.textContent='選項已變更，請重新查整批。'
        for(const item of work){item.hit.quote='';item.label.textContent=''}
        updateMarks()
      }
      const source=drop('runeSource',[['deal','成交優先'],['listing','只看掛單']],'deal',clearPrices)
      const unit=drop('runeUnit',[['','原幣'],['exalted','崇高石 Ex'],['divine','神聖石 D'],['chaos','混沌石 C'],['chance','機會石 Ch']],'',clearPrices)
      const summary=node('small','','runeTotals')
      const work=[]
      const run=button('查整批',()=>{
        if(this.queue){this.cancel();return}
        const {league}=this.state()
        for(const item of work){item.hit.quote='';item.label.textContent=''}
        updateMarks()
        const q=this.queue={work:work.slice(),league,run,count:0,updateMarks,unit:unit.value,deal:source.value==='deal',summary,totals:new Map()}
        summary.textContent=''
        if(!q.deal&&!q.unit){this.next();return}
        q.bookId=++this.bookId
        run.textContent='取消 · 讀取台服成交'
        this.timer=setTimeout(()=>this.acceptBook({id:q.bookId,league}),16000)
        send({action:'exchangeValue',id:q.bookId,game:2,league,includeChance:q.unit==='chance'||work.some(x=>x.s.tag==='chance')})
      },'chip')
      run.id='batchRun'
      if(native&&!international){
        const controls=node('div','','pair')
        controls.append(labeled('符文估價',source),labeled('顯示單位',unit))
        output.append(controls,run,summary)
      }
      for(const hit of result.hits){
        const el=node('div','','bookRow')
        const text=node('span',hit.name+(hit.fuzzy?'（推定）':''))
        const s=analyze(hit.name,market,{hit})
        if(s.gem&&s.level)text.append(node('small','　等級 '+s.level))
        const label=node('small','')
        text.append(label)
        if(!hit.fuzzy)work.push({s,label,hit})
        el.append(text,node('small','× '+hit.quantity+(hit.boxes.length>1?' · '+hit.boxes.length+' 組':'')),button('查價',()=>this.choose(hit.name,true,hit),'chip'))
        output.append(el)
      }
      run.disabled=!work.length
    }
    if(native&&msg.manualCapture&&msg.frame){
      const actions=node('div','','markActions')
      const show=button('回遊戲顯示標記',()=>{
        const rows=scanLabels(result)
        if(!rows.length)return
        this.cancel()
        send({action:'showMarks',frame:msg.frame,rows})
      },'secondary')
      show.id='markLabels'
      const note=node('small')
      updateMarks=()=>{
        const count=scanLabels(result).length
        show.disabled=!count
        note.textContent=count?'本次快照共 '+count+' 處。只在原遊戲視窗顯示 12 秒，空間不足時略過重疊標記。':
          result.type==='runes'?'查整批取得報價後，可將整疊估價標回本次畫面。':'缺少可判斷的階級或位置，請重新框選。'
      }
      updateMarks()
      actions.append(show,note)
      output.querySelector('h3').after(actions)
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
  acceptBook(msg){
    const q=this.queue
    if(!q||!q.bookId||msg.id!==q.bookId)return
    if(!this.valid(q)||msg.league&&msg.league!==q.league){this.cancel();return}
    clearTimeout(this.timer)
    q.bookId=null
    q.book=exchangeBook(msg)
    if(q.deal)q.work=q.work.filter(item=>{
      if(!item.s.bulk)return true
      const value=priced(q.book,item.s.tag,item.hit.quantity,q.unit)||priced(q.book,item.s.tag,item.hit.quantity,'')
      if(!value)return true
      this.runePrice(item,value.amount,value.unit,exchangeNote(value.deal),periodLabel(value.deal))
      q.count++
      return false
    })
    q.updateMarks()
    this.next()
  }
  valid(q){
    const state=this.state()
    return $('utility').open&&state.game===2&&state.league===q.league&&!international
  }
  runePrice(item,value,coin,note,source){
    const q=this.queue
    const factor=q.unit?unitRate(q.book,coin,q.unit):1
    if(q.unit&&factor){value*=factor;coin=q.unit}
    const name=money[coin]||this.state().db.currencies.get(coin)||coin
    const total=Number(value.toPrecision(5))+' '+name
    item.hit.quote='約 '+total+' · '+source
    item.label.textContent='　'+item.hit.quote+'（'+note+'）'
    q.totals.set(coin,(q.totals.get(coin)||0)+value*Math.max(1,item.hit.boxes.length))
    q.summary.textContent='已估項目合計　'+[...q.totals].map(([key,n])=>Number(n.toPrecision(5))+' '+shortCoin(key)).join(' ／ ')
  }
  next(retry=false){
    const q=this.queue
    if(!q)return
    if(!this.valid(q)){this.cancel();return}
    if(!retry&&!q.work.length){
      q.run.textContent='完成 '+q.count+' 筆 · 再查一次'
      this.queue=null
      return
    }
    if(!retry){q.current=q.work.shift();q.retried=false}
    q.run.textContent='取消 · 尚餘 '+(q.work.length+1)+' 件'
    const {s,label}=q.current
    label.textContent='　查詢中…'
    try{
      const job=plan(s,q.league,{level:s.level||'',status:s.bulk?'online':'available',currency:s.bulk?'':'all'})
      q.id=--this.serial
      send({action:'price',id:q.id,sampleOnly:true,game:2,league:q.league,op:job.op,body:JSON.stringify(formatQueryBody(job))})
    }catch(e){this.cancel();label.textContent='　'+e.message}
  }
  accept(msg){
    const q=this.queue
    if(!q||msg.id!==q.id||!q.current)return
    if(!this.valid(q)){this.cancel();return}
    const {s,label}=q.current
    if(msg.error){
      if(!String(msg.error).includes('429')&&!q.retried&&Number.isInteger(msg.retry)&&msg.retry>0&&msg.retry<=30){
        q.retried=true;q.id=null
        const end=Date.now()+msg.retry*1000
        const wait=()=>{
          if(this.queue!==q)return
          const left=Math.ceil((end-Date.now())/1000)
          if(left<=0){this.next(true);return}
          label.textContent='　等 '+left+' 秒後重試一次'
          this.timer=setTimeout(wait,250)
        }
        wait();return
      }
      this.cancel()
      label.textContent='　'+(msg.retry?'請等 '+msg.retry+' 秒後再試。':msg.error)
      return
    }
    const groups=summarize((msg.rows||[]).filter(r=>r.seller!=null&&!(r.seller<0)&&(r.stock==null||r.stock>0)))
    const g=groups[0]
    if(g)this.runePrice(q.current,q.current.hit.quantity*g.median,g.currency,g.listings.length+' 位賣家'+(g.listings.length<3?' · 樣本少':''),'掛單')
    else label.textContent='　查無報價'
    q.updateMarks()
    q.current=null
    q.count++
    if(q.work.length)this.timer=setTimeout(()=>this.next(),(s.bulk?4500:3100)+this.state().prefs.buffer*1000)
    else this.next()
  }
  scan(msg){
    if(this.state().game!==2){toast('畫面辨識適用於二代，請先切換到 PoE 2。');return}
    this.lastScan=msg
    this.open('ocr')
    if(msg.manualCapture&&this.scanBatch&&native){
      const run=this.body.querySelector('#batchRun')
      if(run&&!run.disabled)run.click()
    }
  }
}
