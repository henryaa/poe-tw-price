import {international} from './realm.mjs'
import {$,button,check,drop,go,labeled,native,node,send,store,toast} from './ui.mjs'
import {characterName,localRoles,parseProfile,slotLabel,statNames,changes,roleTime} from './profiles.mjs'
import {gearFromText} from './equipment.mjs'

export const localTime=s=>s?new Date(s).toLocaleString('zh-TW',{hour12:false}):'未提供'
const caption=p=>p.name+' · Lv.'+p.level+' '+p.cls+(p.league?' · '+p.league:'')
export class RoleBook{
  constructor(parent){
    this.owner=parent
    this.all=new Map()
    this.current=store('activeRole')||''
    this.serial=0
    this.page='overview'
    this.ready=this.load()
  }
  async load(){
    if(international)return
    try{
      const rows=await localRoles('list')
      this.all=new Map(rows.map(r=>[r.key,r]))
    }catch{this.message='無法讀取本機紀錄。請檢查瀏覽器的儲存權限。'}
  }
  get profile(){return this.all.get(this.current)?.last}
  get history(){return this.all.get(this.current)?.history||[]}
  get map(){return this.owner.db}
  login(){
    if(international)return
    go('https://poe2db.tw/tw/account')
    this.awaiting=true
    this.preview=null
    this.message='請在新開的編年史頁面選「登入 台服 帳號」，授權後選角色並重新匯入。回到這裡，再核對來源時間。'
    if($('gear').open){this.owner.page='roles';this.owner.draw()}
    else this.owner.open(undefined,'roles')
  }
  resetWatch(){
    clearInterval(this.interval);this.interval=null
    this.pending=null;this.serial++
  }
  select(key){
    this.resetWatch()
    this.current=key;store('activeRole',key||null)
    this.owner.slot=null
    this.owner.hint()
    this.preview=null
    this.page='overview'
    this.historyIndex=0
    this.message=''
  }
  request(mode,name='',automatic=false){
    if(international)return
    if(this.pending||this.owner.state().game!==2)return
    if(!automatic)this.resetWatch()
    const ticket=++this.serial
    this.pending={mode,ticket,name,automatic,key:this.current}
    if(!automatic)this.status('正在讀取角色…')
    send({action:'profile',mode,name,ticket})
  }
  status(text){
    this.message=text
    if($('roleStatus'))$('roleStatus').textContent=text
  }
  async accept(msg){
    const job=this.pending
    if(!job||msg.ticket!==job.ticket)return
    try{
      if(msg.error)throw Error(msg.error)
      if(job.mode==='history'){
        const records=[]
        for(const raw of msg.rows||[]){
          try{records.push(await parseProfile(raw))}catch{}
        }
        if(this.pending!==job||this.current!==job.key)return
        await this.joinHistory(records)
        return
      }
      const p=await parseProfile(msg.content,msg)
      if(this.pending!==job)return
      if(job.automatic&&p.key!==this.current)throw Error('來源角色已切換，已停止定時檢查。請確認後重新讀取。')
      const prior=this.all.get(p.key)?.last
      if(prior)changes(prior,p)
      const verified=prior&&p.key===this.current&&(!prior.sourceTime||p.sourceTime)
      if(verified){
        await this.persist(p,job.mode,job.automatic)
      }else{
        if(job.automatic)throw Error('來源變更，已停止定時檢查。')
        this.preview={p,mode:job.mode}
        this.status('')
        this.redraw()
      }
    }catch(e){this.resetWatch();this.status(e.message+' 未套用新的紀錄。');this.redraw()}
    finally{if(this.pending===job)this.pending=null}
  }
  redraw(){
    if($('gear').open&&this.owner.page==='roles')this.owner.draw()
  }
  async joinHistory(records){
    const key=this.current,before=this.history.length
    const row=await localRoles('history',key,records)
    this.all.set(key,row)
    if(this.current!==key)return
    this.preview=null;this.page='history';this.historyIndex=0
    this.status('已整理 '+row.history.length+' 份歷史紀錄，新增 '+Math.max(0,row.history.length-before)+' 份。現裝未變更。')
    this.redraw()
  }
  async persist(p,mode,automatic=false){
    const key=this.current
    const from=this.all.get(p.key)?.last?.sourceTime
    const row=await localRoles('save',p.key,p)
    this.all.set(row.key,row)
    if(automatic&&this.current!==key)return
    if(!automatic)this.select(p.key)
    this.lastMode=mode
    this.awaiting=false
    if(p.sourceTime&&p.sourceTime===from)this.status('來源尚未更新，時間仍為 '+p.sourceTime+'。如已換裝，請在編年史重新匯入角色。')
    else if(from&&p.sourceTime)this.status('來源已更新　'+from+' → '+p.sourceTime)
    else this.status('已更新本機紀錄。來源時間以紀錄所示為準。')
    this.owner.hint()
    this.redraw()
  }
  async read(text,label){
    this.resetWatch()
    const seq=this.serial
    this.status('正在檢查檔案格式…')
    try{
      const meta={name:label?characterName(label):'本機角色'}
      const p=await parseProfile(text,meta)
      if(this.serial!==seq)return
      const old=this.all.get(p.key)?.last
      if(old&&this.current===p.key&&((p.sourceTime&&old.sourceTime&&p.sourceTime<old.sourceTime)||
        (!p.sourceTime&&!old.sourceTime&&p.checked&&old.checked&&p.checked<old.checked))){
        this.preview={p,mode:'past'};this.status('此檔早於現裝，只能加入歷史。');this.redraw()
        return
      }
      if(old)changes(old,p)
      this.preview={p,mode:'file'};this.status('');this.redraw()
    }catch(e){if(this.serial===seq)this.status(e.message)}
  }
  render(host){
    if(this.owner.state().game!==2){host.append(node('p','靈鑑角色紀錄適用於二代。一代裝備可用換裝頁手動保存。'));return}
    const role=this.profile
    const status=node('div',this.message||'','roleStatus')
    status.id='roleStatus';status.setAttribute('role','status')
    if(this.preview){
      const {p,mode}=this.preview
      const actions=node('div','','flex')
      const ok=button(mode==='past'?'只加入歷史':'儲存並套用',async()=>{
        ok.disabled=true
        try{
          if(mode==='past')await this.joinHistory([p])
          else await this.persist(p,mode)
        }catch(e){ok.disabled=false;this.status(e.message)}
      },'primary')
      actions.append(ok,button('取消',()=>{this.preview=null;this.redraw()},'secondary'))
      host.append(node('h3','確認匯入 · '+caption(p)),this.summary(p),status,
        node('p',mode==='past'?'僅加入星衡內的變動歷史，不切換現裝。':'僅儲存在這台裝置。套用後，查價與掛單會依角色對應部位比較。'),actions)
      if(mode!=='past'&&this.all.has(p.key))host.append(node('p','與目前紀錄比較　'+(changes(this.all.get(p.key).last,p).join('、')||'沒有變動')))
      this.inventory(host,p,false)
      return
    }
    const row=node('div','','roleSelect')
    const select=drop('roleSelect',[['','手動裝備'],...[...this.all].map(([key,r])=>[key,caption(r.last)])],this.current,key=>{
      this.select(key);this.lastMode=null;this.redraw()
    })
    select.setAttribute('aria-label','目前角色')
    row.append(select)
    if(native)row.append(button('讀取靈鑑',()=>this.request('local'),'chip'))
    const file=node('input');file.type='file';file.hidden=true
    file.id='roleFile';file.accept='.json,.xml,.txt,application/json,application/xml,text/xml,text/plain'
    const alias=node('input');alias.id='importAlias';alias.placeholder='PoB 2 本機名稱，選填';alias.maxLength=64
    file.onchange=async()=>{
      const f=file.files?.[0]
      if(!f)return
      if(f.size>6000000){this.status('請使用 6 MB 以內的檔案。');file.value='';return}
      try{await this.read(await f.text(),alias.value.trim())}catch{this.status('無法讀取檔案。')}
      file.value=''
    }
    row.append(button('開啟檔案',()=>file.click(),'chip'),file,button('編年史登入／更新 ↗',()=>this.login(),'chip'))
    host.append(row,status)
    const source=node('details','','sourcePane')
    source.open=!role||!!this.awaiting
    source.append(node('summary','匯入角色 · 靈鑑、PoB 2 與編年史'))
    const form=node('div','','sourceForm')
    const localHelp=node('p',(native?'「讀取靈鑑」僅讀取執行中的靈鑑所寫入的最新資料。':'')+'「開啟檔案」可選靈鑑的最新角色資料.json、歷史快照或 PoB 2 XML。')
    const code=node('textarea');code.id='roleCode';code.maxLength=6000000;code.spellcheck=false
    code.placeholder='在此貼上 PoB 2 匯出碼、XML 或靈鑑 JSON'
    const group=node('div','','roleSelect')
    group.append(alias,button('預覽貼上內容',()=>this.read(code.value,alias.value.trim()),'chip'))
    if(native){
      const name=node('input');name.id='publicRole';name.maxLength=340;name.placeholder='已公開的角色名或配裝連結'
      name.value=role&&role.source!=='PoB 2'?role.name:''
      const controls=node('div','','roleSelect')
      const submit=()=>{try{this.request('public',characterName(name.value))}catch(e){this.status(e.message)}}
      name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)submit()}
      controls.append(name,button(this.awaiting?'匯入後重新讀取':'查詢公開角色',submit,'chip'))
      form.append(controls,node('small','查詢或啟用定時檢查會將角色名傳給 poe2db.tw。授權在台服官網完成，星衡不接收密碼或授權碼。'))
    }else if(this.awaiting)form.append(node('p','網頁版請從編年史複製新的 PoB 2 匯出碼到下方，或選取更新後的角色檔。'))
    form.append(localHelp,code,group)
    form.append(node('small','角色紀錄放在本機，不會加入公開專案。網頁版和桌面版的儲存空間各自獨立。'))
    source.append(form);host.append(source)
    if(!role)return
    host.append(this.summary(role))
    const mode=role.source==='靈鑑'?'local':role.source==='編年史'?'public':''
    if(mode&&native){
      const watch=node('div','','flex')
      watch.append(button(mode==='local'?'更新靈鑑紀錄':'重新查詢公開角色',()=>this.request(mode,role.name),'chip'),
        check('本次啟動每 15 分鐘檢查一次'+(mode==='local'?'靈鑑':'編年史'),!!this.interval,v=>{
          this.resetWatch()
          if(v)this.interval=setInterval(()=>this.request(mode,role.name,true),900000)
        }))
      host.append(watch)
    }
    const nav=node('div','','tabs')
    for(const [key,title] of [['overview','裝備'],['skills','技能與輔助'],['tree','天賦'],['stats','面板'],['history','歷史']]){
      const b=button(title,()=>{this.page=key;this.redraw()})
      b.setAttribute('aria-pressed',String(this.page===key));nav.append(b)
    }
    host.append(nav)
    if(this.page==='overview')this.inventory(host,role,true)
    else if(this.page==='skills'){
      for(const [i,group] of role.skills.entries()){
        const slot=node('div','','profileBlock')
        const [main,...links]=group.split(' / ')
        const translate=x=>x.replace(/^(〔停用〕)?(.*?)(?= Lv\.)/,(raw,tag,name)=>(tag||'')+(Object.hasOwn(this.map.names,name)?this.map.names[name]:name))
        slot.append(node('strong',(i+1)+'　'+translate(main)))
        if(links.length)slot.append(node('div',links.map(translate).join('　·　')))
        host.append(slot)
      }
    }else if(this.page==='tree'){
      host.append(node('p','來源樹版本 '+(role.tree||'未提供')+'　·　已配置節點編號 '+role.nodes.length+' 個。請核對來源時間。'),
        node('div',role.nodes.join('　'),'profileBlock nodeIds'))
    }else if(this.page==='stats'){
      const list=node('div','','profileStats')
      for(const [key,value] of Object.entries(role.stats)){
        const cell=node('div');cell.append(node('small',statNames[key]),node('strong',String(value)+(/Resist|Chance/.test(key)?'%':'')));list.append(cell)
      }
      if(!list.childElementCount)host.append(node('p','這份角色檔未提供角色面板數值。換裝時可在「角色試算」輸入遊戲顯示值。'))
      else host.append(list)
    }else this.versions(host)
    const remove=button('刪除此角色在星衡的紀錄',()=>{
      remove.replaceWith(button('確認刪除星衡內的角色與歷史',async()=>{
        try{
          await localRoles('remove',role.key)
          this.all.delete(role.key);this.select('');this.redraw()
        }catch(e){this.status(e.message)}
      },'chip bad'),button('取消',()=>this.redraw(),'link'))
    },'link')
    host.append(remove)
  }
  summary(p){
    const block=node('div','','profileBlock')
    block.append(node('strong',caption(p)+'　·　武器組 '+p.weapon),
      node('div',Object.keys(p.items).length+' 件裝備　'+p.skills.length+' 組技能　'+p.nodes.length+' 個節點編號'),
      node('div',p.source+'　·　來源時間 '+(p.sourceTime||'未提供'),'wait'),
      node('small',(p.checked?'紀錄檢查 '+localTime(p.checked)+'　·　':'')+'星衡讀取 '+localTime(p.received)))
    if(p.changes?.length)block.append(node('div','最近變動　'+p.changes.join('、')))
    return block
  }
  inventory(host,p,compare){
    const grid=node('div','','roleInventory')
    for(const [slot,raw] of Object.entries(p.items)){
      const g=gearFromText(raw,2,this.map,slot)
      const item=node('details','','profileBlock')
      const title=node('summary',slotLabel(slot)+'　'+(g?.name||raw.split('\n')[1]||'物品'))
      item.append(title)
      if(g?.base&&g.name!==g.base)item.append(node('small',g.base))
      if(g&&compare&&Object.keys(g.stats).length){
        item.append(button(compare==='past'?'與目前比較':'比較此部位',()=>{
          this.owner.slot=slot;this.owner.candidate=compare==='past'?g:null
          this.owner.useSlot(slot)
        },'chip'))
      }
      item.append(node('pre',raw));grid.append(item)
    }
    host.append(grid)
  }
  versions(host){
    const history=this.history
    if(!history.length)return
    if(native&&this.profile.source==='靈鑑'){
      host.append(button('從靈鑑讀取同角色歷史',()=>this.request('history'),'chip'))
    }
    const sel=drop('historyEntry',history.map((p,i)=>[String(i),(i===0?'最新變動　':'')+roleTime(p)+'　·　'+p.changes.join('、')]),String(this.historyIndex||0),v=>{
      this.historyIndex=Number(v);this.redraw()
    })
    const item=history[this.historyIndex||0]||history[0]
    host.append(labeled('最近 40 次有變動的快照，重複讀取不另計',sel),this.summary(item))
    if(item!==history[0]){
      const current=this.profile
      const before=new Set(item.nodes),after=new Set(current.nodes)
      const newly=current.nodes.filter(x=>!before.has(x)),removed=item.nodes.filter(x=>!after.has(x))
      if(newly.length||removed.length)host.append(node('p','此後新增　'+(newly.join('、')||'無')+'　／　移除　'+(removed.join('、')||'無')))
      const fields=node('div','','profileBlock')
      for(const [key,title] of Object.entries(statNames)){
        const a=item.stats[key],b=current.stats[key]
        if(a==null||b==null||a===b)continue
        fields.append(node('div',title+'　'+a+' → '+b+'　('+(b>a?'+':'')+Number((b-a).toFixed(3))+')'))
      }
      if(fields.childElementCount)host.append(node('small','來源面板差異可能同時包含等級、技能與天賦變動。'),fields)
    }
    this.inventory(host,item,item===history[0]?true:'past')
  }
}
