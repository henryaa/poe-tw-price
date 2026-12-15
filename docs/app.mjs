import {leagues,money,catalog,parseItem,request,summarize,examples} from './core.mjs'
const $=id=>document.getElementById(id)
const native=location.host==='xingheng.local' ? window.chrome?.webview : null
const root='https://github.com/henryaa/poe-tw-price'
const store=(key,value)=>{try{key='xingheng.tw.'+key;if(value===undefined)return localStorage.getItem(key);localStorage.setItem(key,value)}catch{}}
let game=store('game')==='1'?1:2, db, item, serial=0, loading=0, editing=false
const data={}, live={}, preferred={}, cache=new Map()
const node=(type,text='',cls='')=>{const el=document.createElement(type);el.textContent=text;if(cls)el.className=cls;return el}
const button=(text,fn)=>{const el=node('button',text);el.onclick=fn;return el}
const send=msg=>native.postMessage(JSON.stringify(msg))
const amount=n=>n.toLocaleString('zh-TW',{maximumSignificantDigits:6})
const coin=key=>money[key]||db?.currencies.get(key)||key
const league=()=>$('league').value==='*'?$('custom').value.trim():$('league').value
const error=text=>{$('error').hidden=!text;$('error').textContent=text}
function choices(el, pairs, value){
  el.replaceChildren(...pairs.map(([key,name])=>new Option(name,key)))
  if(pairs.some(([key])=>key===value))el.value=value
}
function setLeagues(value){
  const list=live[game]||leagues[game]
  const selected=value||preferred[game]||store('league'+game)||list[0]
  choices($('league'),[...list.map(s=>[s,s]),['*','自訂聯盟…']],list.includes(selected)?selected:'*')
  $('customLine').hidden=$('league').value!=='*'
  if(!$('customLine').hidden)$('custom').value=selected==='*'?'':selected
}
function modes(keep=false){
  const bulk=item?.bulk
  const status=bulk?[['online','在線'],['any','含離線']]:[['available','即時或在線'],['securable','僅限即時交易'],['online','在線'],['any','含離線']]
  choices($('status'),status,keep?$('status').value:'')
  const coins=(game===2?['exalted','divine','chaos']:['chaos','divine','exalted']).filter(c=>c!==item?.tag).map(c=>[c,coin(c)])
  if(!bulk)coins.unshift(['','所有通貨'])
  choices($('currency'),coins,keep?$('currency').value:'')
  $('payLabel').firstElementChild.textContent=bulk?'支付通貨':'計價通貨'
}
function empty(title,detail,offer=false){
  $('stamp').textContent=''
  const el=node('div','','empty'),img=node('img')
  img.src='compass.svg';img.alt='';img.width=318;img.height=186
  el.append(img,node('strong',title),node('p',detail))
  if(offer&&!native){const a=node('a','下載免安裝版，直接看掛單 ↗');a.href=$('download').href;el.append(a)}
  $('output').replaceChildren(el)
}
function changed(){
  serial++
  error('')
  $('price').disabled=!item
  $('trade').disabled=!item
  if(!item)empty('等候物品資料',native?'在遊戲中將游標移到物品上，按 Ctrl + D。也可以在這裡貼上物品文字。':'遊戲裡按 Ctrl + C 複製物品，再貼到這裡。也可以選一個範例試試看。')
  else if(!native)empty('已準備搜尋「'+(item.unique?item.name:item.base)+'」','按下「前往台服查價」即可在官方交易站查看掛單。交易站可能要求登入。',true)
  else empty('已辨識「'+(item.unique?item.name:item.base)+'」',item.rare?'勾選想比較的詞綴，調整範圍後查價。未勾選時只比對同底材的非傳奇物品。':'確認聯盟和交易條件後，就能查詢台服掛單。')
}
function field(label,id,value,options){
  const el=node('label',label),input=node(options?'select':'input')
  input.id=id
  if(options)choices(input,options,value)
  else{input.type='number';input.min=1;input.max=999;input.placeholder='不限';input.value=value||''}
  el.append(input);$('extra').append(el)
}
function filters(){
  $('extra').replaceChildren();$('mods').replaceChildren()
  if(!item||item.bulk)return
  if(item.lvl)field('最低物品等級','ilvl','')
  if(item.gem)field('最低寶石等級','level',item.level)
  if(item.quality)field('最低品質 %','quality',item.quality)
  if(item.gem||item.lvl||item.unique||item.rare)field('汙染狀態','corrupted',item.corrupted?'true':'',[['','不限'],['false','未汙染'],['true','已汙染']])
  if(item.mods.length){
    $('mods').append(node('h3','勾選要比對的詞綴　／　下限・上限'))
    for(const m of item.mods){
      const row=node('div','','mod'),label=node('label'),check=node('input')
      check.type='checkbox';check.value=m.id
      const source={implicit:'固定',crafted:'工藝',fractured:'破裂',desecrated:'褻瀆',rune:'符文',enchant:'附魔'}[m.kind]
      label.append(check,node('span',(source?'〔'+source+'〕':'')+m.text))
      row.append(label)
      for(const edge of ['下限','上限']){
        const num=node('input')
        num.type='number';num.step='any';num.placeholder=edge;num.disabled=true
        num.setAttribute('aria-label',m.text+edge)
        if(m.value!==null && (m.value>=0)===(edge==='下限'))num.value=m.value
        row.append(num)
      }
      check.oninput=()=>{for(const n of row.querySelectorAll('[type=number]'))n.disabled=!check.checked}
      $('mods').append(row)
    }
  }
  if(item.unmatched.length){
    const d=node('details');d.append(node('summary','未納入搜尋的文字（'+item.unmatched.length+'）'))
    for(const s of item.unmatched)d.append(node('div',s))
    $('mods').append(d)
  }
}
function render(){
  $('editor').hidden=!!item&&!editing
  $('item').hidden=!item
  $('suggest').replaceChildren()
  if(item){
    $('kind').textContent=item.kind==='交換'?'大宗':item.kind==='中'?'一般':item.kind
    $('name').textContent=item.name
    $('base').textContent=[item.name!==item.base?item.base:'',item.lvl?'物品等級 '+item.lvl:'',item.bulk?'數量 '+item.stack:'',item.corrupted?'已汙染':''].filter(Boolean).join(' · ')
    $('notice').textContent=item.unid?'未鑑定物品會比對同底材與鑑定狀態，無法確認傳奇名稱。':!item.known?'字典尚未收錄，請確認物品名稱後再送出。':item.rare?'依同底材的非傳奇物品搜尋。可勾選下方詞綴縮小範圍。':item.bulk?'查詢買入一件需要多少支付通貨。':''
  }
  modes($('status').dataset.mode===(item?.bulk?'exchange':'search'));filters();changed()
  $('status').dataset.mode=item?.bulk?'exchange':'search'
}
function parse(text,commit=true){
  if(!db)return
  if($('input').value!==text)$('input').value=text
  item=null;editing=!commit
  let failure=''
  try{item=parseItem(text,db)}catch(e){failure=e.message}
  render()
  const word=text.trim()
  if(!item && word && !word.includes('\n') && word.length<32){
    const picks=[...db.names.keys()].filter(n=>n.includes(word)).slice(0,6)
    for(const pick of picks)$('suggest').append(button(pick,()=>parse(pick)))
    if(picks.length)failure=''
  }
  error(failure)
}
async function switchGame(num){
  const token=++loading
  game=num;store('game',num);db=null;item=null
  for(const i of [1,2])$('poe'+i).setAttribute('aria-pressed',String(i===game))
  setLeagues();render()
  try{
    data[num]??=await fetch('data/poe'+num+'.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(catalog)
    if(token!==loading)return
    db=data[num];parse($('input').value)
    if(native&&!live[num])send({action:'leagues',game:num})
  }catch{error('繁中字典讀取失敗，請重新開啟星衡。')}
}
function query(){
  const opts={currency:$('currency').value,status:$('status').value}
  for(const el of $('extra').querySelectorAll('input,select')){
    if(!el.checkValidity())throw Error('請檢查等級或品質的範圍。')
    opts[el.id]=el.value
  }
  opts.mods=[...$('mods').querySelectorAll('.mod')].filter(row=>row.querySelector('input').checked).map(row=>{
    const [check,min,max]=row.querySelectorAll('input')
    if(!min.checkValidity()||!max.checkValidity())throw Error('請檢查詞綴的上下限。')
    return {id:check.value,min:min.value,max:max.value}
  })
  return request(item,game,league(),opts)
}
function results(res,saved=false){
  if(res.error){empty('暫時無法查價',res.error);return}
  const groups=summarize(res.rows)
  if(!groups.length){
    empty(res.total?'沒有可比較的標價':'沒有符合條件的掛單',item.bulk?'試試其他支付通貨或包含離線賣家。交易站大宗掛單與遊戲內通貨市集不同。':'可放寬詞綴、汙染或掛單狀態，也請確認遊戲和聯盟。')
    return
  }
  $('stamp').textContent=(saved?'快取 · ':'')+new Date(res.time).toLocaleTimeString('zh-TW',{hour12:false})
  const tabs=node('div','','tabs'),body=node('div')
  function pick(index){
    const {currency,min,median,listings}=groups[index], unit=coin(currency)
    ;[...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
    const metrics=node('div','','metrics')
    for(const [title,n] of [['樣本最低價',min],['樣本中位數',median]]){
      const m=node('div')
      m.append(node('span',title+' · '+unit),node('strong',amount(n)));metrics.append(m)
    }
    body.replaceChildren(metrics)
    if(item.bulk&&item.stack>1)body.append(node('div',item.stack+' 件按中位單價約 '+amount(item.stack*median)+' '+unit,'total'))
    const list=node('div','','list')
    for(const [i,r] of listings.entries()){
      const row=node('div','','row')
      row.append(node('span',String(i+1).padStart(2,'0')),node('b',amount(r.price)+' '+unit))
      let detail=''
      if(item.bulk)detail=r.amount+' 換 '+r.units+' · 庫存 '+r.stock
      else if(r.indexed){
        const minutes=Math.max(0,Math.floor((res.time-Date.parse(r.indexed))/60000))
        detail=minutes<1?'剛上架':minutes<60?minutes+' 分前':minutes<1440?Math.floor(minutes/60)+' 小時前':Math.floor(minutes/1440)+' 天前'
      }
      row.append(node('span',detail));list.append(row)
    }
    body.append(list,node('div','共 '+res.total+' 筆。前 '+res.sample+' 筆中有 '+listings.length+' 位賣家以'+unit+'標價，每人取最低單價。','note'))
    if(listings.length<3)body.append(node('div','樣本不足 3 位賣家，估價請謹慎。','warning'))
  }
  groups.forEach((g,i)=>tabs.append(button(coin(g.currency)+' · '+g.listings.length,()=>pick(i))))
  $('output').replaceChildren(tabs,body);pick(0)
}
let lastKey=''
function search(external=false){
  try{
    error('')
    const q=query()
    if(external||!native){
      if(native)send({action:'open',url:q.url})
      else window.open(q.url,'_blank','noopener,noreferrer')
      return
    }
    const key=JSON.stringify(q.body)+':'+game+':'+q.league, saved=cache.get(key)
    if(saved&&Date.now()-saved.time<30000){results(saved,true);return}
    lastKey=key
    $('price').disabled=true
    empty('正在查詢台服掛單…',q.league+' · '+(item.unique?item.name:item.base))
    if(innerWidth<=760)$('output').scrollIntoView({block:'start'})
    send({action:'price',id:++serial,game,league:q.league,op:q.op,body:JSON.stringify(q.body)})
  }catch(e){error(e.message)}
}
if(native){
  $('download').hidden=true;$('keys').hidden=false;$('trade').hidden=false
  $('mode').textContent='匿名查價'
  $('hint').textContent='相同查詢會使用 30 秒內的掛單快取'
  $('repo').onclick=e=>{e.preventDefault();send({action:'open',url:root})}
  native.addEventListener('message',ev=>{
    const msg=ev.data
    if(msg.type==='leagues'&&msg.list?.length){
      live[msg.game]=msg.list
      if(game===msg.game){
        const old=league()
        if($('league').value==='*')return
        setLeagues(preferred[game]||store('league'+game)||msg.list[0])
        if(old!==league())changed()
      }
    }
    if(msg.type==='item'){
      if($('guide').open)$('guide').close()
      parse(msg.text||'')
      if(!msg.text)error('這次沒有複製到物品，請將游標移到物品上重試，或手動貼上。')
      if(item?.known&&!item.unid&&(item.unique||item.bulk||item.gem))search()
      window.scrollTo(0,0)
    }
    if(msg.type==='result'&&msg.id===serial){
      $('price').disabled=false;msg.time=Date.now()
      if(!msg.error){if(cache.size>=40)cache.delete(cache.keys().next().value);cache.set(lastKey,msg)}
      results(msg)
    }
  })
}else{
  $('resultTitle').textContent='台服交易站'
  $('price').querySelector('span').textContent='前往台服查價'
  $('hint').textContent='在新分頁查看掛單，交易站可能要求登入'
}
$('help').onclick=()=>$('guide').showModal()
$('close').onclick=()=>$('guide').close()
$('price').onclick=()=>search()
$('trade').onclick=()=>search(true)
$('edit').onclick=()=>{editing=true;$('editor').hidden=false;$('input').select()}
$('clear').onclick=()=>{parse('');$('input').focus()}
$('reset').onclick=()=>{modes();filters();changed()}
$('input').oninput=()=>parse($('input').value,false)
$('input').addEventListener('paste',e=>{const text=e.clipboardData.getData('text');if(text){e.preventDefault();parse(text)}})
document.addEventListener('paste',e=>{
  if($('guide').open||e.defaultPrevented||['INPUT','TEXTAREA'].includes(e.target.tagName))return
  e.preventDefault();parse(e.clipboardData.getData('text'))
})
document.addEventListener('keydown',e=>{
  if($('guide').open||e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'&&native)send({action:'minimize'})
  if(e.key==='Enter'&&(e.ctrlKey||(e.target===$('input')&&!e.shiftKey))){
    e.preventDefault();if(item&&!$('price').disabled)search()
  }
})
for(const id of ['status','currency','extra','mods'])$(id).addEventListener('input',changed)
for(const b of document.querySelectorAll('.examples button'))b.onclick=()=>parse(examples[b.textContent](game))
for(const num of [1,2])$('poe'+num).onclick=()=>{if(game!==num){$('input').value='';switchGame(num)}}
$('league').onchange=()=>{
  const custom=$('league').value==='*'
  $('customLine').hidden=!custom
  if(custom){$('custom').value='';$('custom').focus()}
  else{preferred[game]=league();store('league'+game,league())}
  changed()
}
$('custom').oninput=()=>{preferred[game]=league();store('league'+game,league());changed()}
await switchGame(game)
if(native)send({action:'ready'})
