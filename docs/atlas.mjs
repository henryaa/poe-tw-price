// 地圖檢查只取用這份物品的文字。自訂正則只在可中止的背景執行緒內套用。
const types={
  1:/^(?:地圖|輿圖|劫盜契約書?|契約書|劫盜藍圖|藍圖|探險日誌|遠征日誌)$/,
  2:/^(?:換界石|換界石類|地圖|先驅碑牌|碑牌|探險日誌|遠征日誌)$/
}
export function mapSource(input,game){
  if(typeof input!=='string'||input.length>16000||!types[game])return null
  const text=input.replace(/^\ufeff/,'').replace(/\r/g,'')
  const en=game===2&&/^Item Class\s*:/mi.test(text)
  const type=text.match(/^(?:物品種類|Item Class)[ \t]*[:：][ \t]*([^\n]+)/mi)?.[1].trim()
  if(!(en?/^(?:Waystones?|(?:Precursor )?Tablets?)$/i:types[game]).test(type))return null
  if(!(en?/^Rarity\s*:/im:/^稀有度\s*[:：]/m).test(text)||(text.match(/^(?:稀有度|Rarity)\s*[:：]/gmi)||[]).length!==1)return null
  // 移除進階複製的詞綴階級和擲值範圍，保留物等與地圖數值。
  const lines=text.split('\n').map(s=>s.trim()).filter(s=>s&&
    !/^(?:-{3,}|[{}]|（|備註\s*[:：]|透過個人的地圖裝置|放置於|在地圖裝置)/.test(s))
    .map(s=>s.replace(/(\d)\([+-]?\d+(?:\.\d+)?[-–][+-]?\d+(?:\.\d+)?\)/g,'$1')
      .replace(/ \((?:augmented|implicit|enchant|crafted|fractured|rune|desecrated)\)/gi,'')
      .replace(/：/g,': ').replace(/[ \t]+/g,' ').slice(0,512))
  return {type,lines:lines.slice(0,160),unid:lines.some(line=>/^(?:未鑑定|Unidentified)$/i.test(line))}
}
export function readTerms(text){
  if(typeof text!=='string'||text.length>500)throw Error('請使用 500 字以內的書籤。')
  const parts=[]
  let word='',quote=false
  for(const ch of text.trim()){
    if(ch==='"')quote=!quote
    else if(!quote&&/\s/.test(ch)){if(word)parts.push(word);word=''}
    else word+=ch
  }
  if(quote)throw Error('雙引號尚未成對，請編輯書籤。')
  if(word)parts.push(word)
  if(!parts.length||parts.length>50)throw Error('請使用 1 至 50 組搜尋條件。')
  return parts.map(part=>{
    const negative=part.startsWith('!')
    const body=negative?part.slice(1):part
    if(!body)throw Error('驚嘆號後需要排除條件。')
    return {body,negative}
  })
}
export function matchMap(lines,expression){
  const terms=readTerms(expression).map(t=>{
    let pattern
    try{pattern=new RegExp(t.body,'i')}catch{throw Error('正則式格式錯誤，請編輯書籤。')}
    if(pattern.test(''))throw Error('有條件會比對到空白，請縮小範圍。')
    return {...t,pattern,matched:false}
  })
  const rows=[]
  for(const line of lines){
    let good=false,bad=false
    for(const t of terms)if(t.pattern.test(line)){
      t.matched=true
      if(t.negative)bad=true
      else good=true
    }
    if(good||bad)rows.push({line,bad})
  }
  const missing=terms.filter(t=>!t.negative&&!t.matched).map(t=>t.body)
  return {rows,missing,excluded:rows.filter(r=>r.bad).length}
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=({data})=>{
    try{self.postMessage(matchMap(data.lines,data.text))}
    catch(e){self.postMessage({error:e.message})}
  }
}

export const favoriteLimit=16
function field(value,n){return typeof value==='string'&&value.length<=n?value:''}
export function recipe(value){
  return {terms:field(value?.terms,500),mode:['all','none'].includes(value?.mode)?value.mode:'any',
    level:field(value?.level,24)}
}
// 書籤分享只傳原本四欄。常用、產生器設定和各分頁未存的修改均留在本機。
export function loadDrafts(saved,books){
  const valid=new Set(['',...books.map(b=>b.text)])
  const selected=valid.has(saved?.selected)?saved.selected:''
  const drafts=new Map()
  if(Array.isArray(saved?.drafts))for(const row of saved.drafts){
    if(!Array.isArray(row)||!valid.has(row[0])||!row[1])continue
    const d=row[1]
    drafts.set(row[0],{...recipe(d),title:field(d.title,48),folder:field(d.folder,24),text:field(d.text,4000)})
  }
  return {selected,drafts}
}
export function cleanBookmark(value){
  if(!value||typeof value.title!=='string'||typeof value.text!=='string'||
    !value.title.trim()||!value.text.trim()||value.title.length>48||value.text.length>500||
    (value.folder!=null&&(typeof value.folder!=='string'||value.folder.length>24)))throw Error('請確認書籤名稱、資料夾及搜尋字串。')
  const book={title:value.title.trim(),text:value.text.trim(),folder:value.folder?.trim()||''}
  if(value.favorite===true)book.favorite=true
  if(value.recipe)book.recipe=recipe(value.recipe)
  return book
}
export function shareBookmark(game,book){
  const b=cleanBookmark(book)
  const bytes=new TextEncoder().encode(JSON.stringify([game,b.title,b.text,b.folder]))
  return 'XH1.'+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
export function importBookmark(game,code){
  const s=String(code).trim()
  if(!/^XH1\.[\w-]{6,3200}$/.test(s))throw Error('請貼上星衡產生的完整書籤分享碼。')
  let value
  try{
    const raw=atob(s.slice(4).replace(/-/g,'+').replace(/_/g,'/'))
    value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,c=>c.charCodeAt(0))))
  }catch{throw Error('無法讀取分享碼，請確認沒有缺字。')}
  if(!Array.isArray(value)||value.length!==4||![1,2].includes(value[0]))throw Error('無法辨識分享碼的版本。')
  if(value[0]!==game)throw Error('這是 PoE '+value[0]+' 的書籤，請先切換遊戲版本。')
  return cleanBookmark({title:value[1],text:value[2],folder:value[3]})
}
