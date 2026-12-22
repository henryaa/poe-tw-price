import {$,button,copyText,drop,labeled,node,readSetting,store,toast} from './ui.mjs'
import {cleanBookmark,importBookmark,mapSource,shareBookmark,favoriteLimit,loadDrafts} from './atlas.mjs'

const titleOf=b=>(b.folder?b.folder+' ／ ':'')+b.title
function textField(id,limit,placeholder=''){
  const field=node('input')
  field.id=id;field.maxLength=limit;field.placeholder=placeholder
  return field
}
export class Atlas{
  constructor(state,open){
    this.state=state;this.open=open
    const wide=window.matchMedia('(min-width:811px)')
    const position=()=>wide.matches?document.querySelector('.result').prepend($('mapNote')):$('item').after($('mapNote'))
    wide.addEventListener('change',position)
    position()
  }
  get game(){return this.state().game}
  get key(){return 'bookmarks'+this.game}
  get active(){return store('mapCheck'+this.game)||''}
  get books(){
    const data=readSetting(this.key,[])
    if(!Array.isArray(data))return []
    return data.flatMap(b=>{
      try{return [cleanBookmark(b)]}catch{return []}
    })
  }
  get draftKey(){return 'regexDrafts'+this.game}
  drafts(books=this.books){return loadDrafts(readSetting(this.draftKey,null),books)}
  remember({selected,drafts}){
    const payload=JSON.stringify({selected,drafts:[...drafts]})
    store(this.draftKey,payload)
    if(store(this.draftKey)!==payload)toast('無法記住草稿，請檢查本機儲存空間。')
  }
  toggleFavorite(book){
    const all=this.books
    if(!book.favorite&&all.filter(b=>b.favorite).length>=favoriteLimit){
      toast('常用方案最多 16 筆，請先取消一筆常用。');return false
    }
    return this.write(all.map(b=>b.text===book.text?{...b,favorite:!b.favorite}:b))
  }
  select(text){
    store('mapCheck'+this.game,text||null)
    if(this.active!==text)toast('無法儲存地圖檢查，請確認本機儲存空間。')
    this.review()
  }
  save(book,prior='',fromSearch=false){
    let entry
    try{entry=cleanBookmark(book)}catch(e){toast(e.message);return false}
    const previous=this.books,remaining=previous.filter(b=>b.text!==prior)
    if(remaining.some(b=>b.text===entry.text)){toast('已有相同的搜尋字串，請到書籤編輯原項目。');return false}
    if(!prior&&remaining.length>=100){toast('書籤已滿，請先移除不需要的項目。');return false}
    if(entry.favorite&&remaining.filter(b=>b.favorite).length>=favoriteLimit){
      toast('常用方案最多 16 筆，請先取消一筆常用。');return false
    }
    const draft=this.drafts()
    if(!this.write([entry,...remaining]))return false
    if(fromSearch||prior){
      if(fromSearch){
        draft.drafts.delete(draft.selected)
        draft.selected=entry.text
      }else{
        // 從書籤頁改名或搬資料夾，保留搜尋頁尚未存入書籤的修改。
        const edit=draft.drafts.get(prior),old=previous.find(b=>b.text===prior)
        if(edit&&old){
          for(const k of ['title','folder','text'])if(edit[k]===old[k])edit[k]=entry[k]
          draft.drafts.delete(prior)
          draft.drafts.set(entry.text,edit)
        }
        if(draft.selected===prior)draft.selected=entry.text
      }
      this.remember(draft)
    }
    if(prior&&this.active===prior)this.select(entry.text)
    else this.review()
    this.open('bookmarks')
    return true
  }
  write(books){
    const old=store(this.key)===null?[]:readSetting(this.key,null)
    if(!Array.isArray(old)||old.length!==this.books.length){
      toast('舊書籤格式異常，已保留原始資料。');return false
    }
    const value=JSON.stringify(books)
    store(this.key,value)
    if(store(this.key)===value)return true
    toast('書籤未儲存，請確認瀏覽器允許本機儲存。')
    return false
  }
  review(){
    this.stop?.()
    const host=$('mapNote'),{game,currentText}=this.state()
    host.replaceChildren()
    const source=mapSource(currentText,game)
    host.hidden=!source
    if(!source)return
    const books=this.books,active=this.active
    const book=books.find(b=>b.text===active)
    const bar=node('div','','mapBar')
    const list=drop('mapBook',[['','不檢查'],...books.map(b=>[b.text,titleOf(b)])],book?.text||'',value=>this.select(value))
    list.setAttribute('aria-label','地圖檢查書籤')
    bar.append(node('strong','地圖檢查'),list,button(books.length?'管理':'建立書籤',()=>this.open(books.length?'bookmarks':'search'),'link'))
    host.append(bar)
    if(!book)return
    const status=node('div','','mapStatus')
    status.setAttribute('role','status');host.append(status)
    if(source.unid){status.textContent='未鑑定，無法檢查隱藏詞綴。';return}
    status.textContent='正在檢查…'
    const warn=text=>{status.classList.add('bad');status.textContent=text}
    let worker
    try{worker=new Worker(new URL('./atlas.mjs',import.meta.url),{type:'module'})}
    catch{warn('目前無法啟動檢查，請自行核對原文。');return}
    let done=false
    const stop=this.stop=()=>{
      done=true;clearTimeout(timer);worker.terminate()
      if(this.stop===stop)this.stop=null
    }
    const timer=setTimeout(()=>{stop();warn('檢查逾時，請簡化正則式或更換書籤。')},1600)
    worker.onerror=e=>{
      e.preventDefault()
      if(done)return
      stop();warn('無法完成檢查，請重新選擇書籤。')
    }
    worker.onmessage=({data})=>{
      if(done)return
      stop()
      if(data.error){warn(data.error);return}
      const {rows,missing,excluded}=data
      const caption=[]
      if(excluded)caption.push('排除條件命中 '+excluded+' 行')
      if(missing.length)caption.push('缺少 '+missing.length+' 組指定條件')
      if(!caption.length)caption.push(rows.length?'符合書籤條件':'未找到指定的排除詞綴')
      status.classList.add(excluded?'bad':missing.length?'wait':'good')
      status.textContent=caption.join(' · ')
      const detail=node('details','','mapLines')
      detail.open=!!excluded||!!missing.length
      detail.append(node('summary','比對明細 · '+rows.length+' 行'))
      for(const {line,bad} of rows)detail.append(node('div',(bad?'排除　':'符合　')+line,bad?'bad':'good'))
      for(const term of missing)detail.append(node('div','未找到　'+term,'wait'))
      if(rows.length||missing.length)host.append(detail)
      host.append(node('small','只檢查已複製的文字，請核對原物品。'))
    }
    worker.postMessage({lines:source.lines,text:book.text})
  }
  library(host){
    const game=this.game,books=this.books
    const top=node('div','','flex')
    top.append(button('新增書籤',()=>{
      this.remember({...this.drafts(),selected:''})
      this.open('search')
    },'chip'),
      button('匯入分享碼',()=>this.importForm(host),'chip'))
    host.append(top,node('p','PoE '+game+' · 在地圖檢查選取一個書籤。符合的詞綴會標綠，驚嘆號開頭的排除條件會標紅。僅比對本機文字。'))
    if(!books.length){host.append(node('small','還沒有書籤。先從倉庫搜尋存一組詞綴，或貼上星衡的分享碼。'));return}
    const selector=drop('activeMap',[['','不檢查'],...books.map(b=>[b.text,titleOf(b)])],this.active,text=>this.select(text))
    host.append(labeled('地圖檢查',selector))
    const search=textField('findBook',80,'搜尋名稱、資料夾或字串')
    search.type='search';search.setAttribute('aria-label','搜尋書籤')
    const folders=[...new Set(books.map(b=>b.folder))].sort((a,b)=>a.localeCompare(b,'zh-TW'))
    const filter=drop('folderFilter',[['*','所有資料夾'],...folders.map((f,i)=>[String(i),f||'未分類'])],'*')
    filter.setAttribute('aria-label','篩選資料夾')
    const pair=node('div','','pair'),body=node('div','','bookShelf')
    pair.append(search,filter);host.append(pair,body)
    const show=()=>{
      body.replaceChildren()
      const needle=search.value.trim().toLowerCase()
      for(const b of books){
        if(filter.value!=='*'&&b.folder!==folders[Number(filter.value)])continue
        if(!(titleOf(b)+' '+b.text).toLowerCase().includes(needle))continue
        const card=node('div','','bookCard'),actions=node('div','','flex')
        card.append(node('strong',titleOf(b)),node('code',b.text))
        actions.append(button('複製',()=>copyText(b.text),'chip'),
          button(b.favorite?'取消常用':'加入常用',()=>{if(this.toggleFavorite(b))this.open('bookmarks')},'chip'),
          button('編輯',()=>this.edit(host,b,true),'chip'),
          button('分享碼',()=>{
            const code=shareBookmark(game,b)
            const existing=card.querySelector('textarea')
            if(existing){existing.closest('label').remove();return}
            const out=node('textarea');out.readOnly=true;out.value=code
            out.onfocus=()=>out.select()
            card.append(labeled('星衡分享碼 · 只含這筆書籤',out))
            copyText(code)
          },'chip'),
          button('移除',e=>{
            const yes=button('確定移除',()=>{
              if(!this.write(this.books.filter(x=>x.text!==b.text)))return
              this.remember(this.drafts())
              if(this.active===b.text)this.select('')
              else this.review()
              this.open('bookmarks')
            },'chip bad')
            e.currentTarget.replaceWith(yes,button('取消',show,'link'))
          },'link'))
        card.append(actions);body.append(card)
      }
      if(!body.childElementCount)body.append(node('p','沒有符合的書籤。'))
    }
    search.oninput=filter.onchange=show
    show()
  }
  importForm(host){
    const code=node('textarea')
    code.maxLength=3300;code.id='shareCode'
    host.replaceChildren(labeled('貼上星衡書籤分享碼',code),
      node('p','請先預覽內容。確認儲存後才會加入書籤。'),
      button('預覽書籤',()=>{
        try{this.edit(host,importBookmark(this.game,code.value),false)}
        catch(e){toast(e.message)}
      },'primary'),button('返回書籤',()=>this.open('bookmarks'),'link'))
  }
  edit(host,b,editing){
    const name=textField('editBookName',48),folder=textField('editBookFolder',24,'未分類'),query=node('textarea')
    name.value=b.title;folder.value=b.folder;query.value=b.text;query.maxLength=500;query.id='editBookText'
    host.replaceChildren(node('h3',editing?'編輯書籤':'預覽分享內容'),labeled('書籤名稱',name),
      labeled('資料夾',folder),labeled('搜尋字串',query),button('確認儲存',()=>{
        this.save({title:name.value,folder:folder.value,text:query.value,favorite:b.favorite,
          recipe:query.value===b.text?b.recipe:null},editing?b.text:'')
      },'primary'),button('取消',()=>this.open('bookmarks'),'link'))
  }
}
