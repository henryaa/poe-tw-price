import {$,button,choices,node,showDialog} from './ui.mjs'
import {english} from './locale.mjs'
import {international} from './realm.mjs'
import {expandDrops} from './codex-valuables.mjs'
import {withDrops,kinds as cats,filters,inKind,showIcon} from './codex-drops.mjs'
import {valuables,resumeUpdates} from './codex-prices-ui.mjs'
import {damage,findAffinity,kinds,scopes,searchDrops,selectedTalents,types} from './codex.mjs'

const tr=(tw,en)=>english?en:tw
const div=cls=>node('div','',cls)
const note=text=>node('small',text,'cxNote')
function field(label,control){
  const wrap=node('label')
  wrap.append(note(label),control)
  return wrap
}
function select(options,value=''){
  const el=node('select')
  choices(el,options,value)
  return el
}
function input(label,type='search'){
  const el=node('input')
  el.type=type
  el.placeholder=label
  el.setAttribute('aria-label',label)
  return el
}
let pending,dropFiles
export const supplement=()=>dropFiles??=Promise.all(['codex-unique','codex-tw-prices'].map(async name=>{
 const r=await fetch(new URL('./data/'+name+'.json',import.meta.url))
 if(!r.ok)throw Error('codex')
 return r.json()
})).catch(e=>{dropFiles=null;throw e})
export function loadCodex(){
  return pending??=fetch(new URL('./data/codex.json',import.meta.url)).then(res=>{
    if(!res.ok)throw Error('codex')
    return res.json()
  }).catch(e=>{pending=null;throw e})
}
let extras
function extraData(){
 return extras??=Promise.all(['codex-gems','codex-extra-prices'].map(async name=>{
  const res=await fetch(new URL('./data/'+name+'.json',import.meta.url))
  if(!res.ok)throw Error('drops')
  return res.json()
 })).catch(e=>{extras=null;throw e})
}
export function syncDropUpdates(state){
 resumeUpdates(state,async db=>{
  const [data,[patch],[gems,prices]]=await Promise.all([loadCodex(),supplement(),extraData()])
  return withDrops(expandDrops(data,patch),gems,db,prices.market)
 })
}
const probability={
  pool:['保底池內估計','Estimated within guaranteed pool'],
  ore:['星光礦估計','Estimated per ore'],
  extra:['額外掉落估計','Estimated extra drop'],
  estimate:['估計','Estimate'],
  guarantee:['條件保底','Conditional guarantee'],
  unknown:['機率未知','Rate unknown']
}
function drops(box,data,state,affinity){
  const bar=div('cxBar')
  const query=input(tr('名稱、底材或掉落來源','Name, base or source'))
  const group=select([['',tr('全部來源','All sources')],['world',tr('世界掉落','World drop')],...data.groups.map(g=>[g.key,tr(g.tw,g.en)])])
  const category=select([['',tr('所有物品','All items')],...filters(data.items,english)])
  const mode=select([['',tr('全部機率','All rates')],['numeric',tr('有數值','With rates')],['guarantee',tr('條件保底','Guaranteed')],['unknown',tr('未知','Unknown')]])
  bar.append(query,field(tr('來源','Source'),group),field(tr('類別','Category'),category),field(tr('機率','Rate'),mode))
  const current=state().sheet
  const name=current?.item?.name||current?.name
  if(typeof name==='string'&&name)bar.append(button(tr('帶入查價物品','Use current item'),()=>{
    query.value=name
    group.value=category.value=mode.value=''
    draw()
  }))
  const list=div('cxList'),summary=div('cxSummary')
  const groups=new Map(data.groups.map(g=>[g.key,g]))
  const m=data.meta
  box.append(bar,summary,list,note('PoE2Lab · '+m.revision.slice(0,7)+' · PoE2DB · '+tr('台服交易清單。社群紀錄，非官方機率。保底池內機率只計該池。＊台服名稱待核。','TW catalog. Community estimates. Pool rates only apply within the specified pool.')))
  function draw(){
    const rows=searchDrops(data,{query:query.value,group:group.value,mode:mode.value}).filter(i=>inKind(i,category.value))
    const selected=groups.get(group.value)
    summary.textContent=rows.length+' / '+data.items.length+' · '+tr('有機率數值 ','Numeric rates ')+rows.filter(i=>i.rate!=null).length+(selected?' · '+selected.entry:'')
    list.replaceChildren()
    list.scrollTop=0
    let shown=0
    function more(){
      for(const i of rows.slice(shown,shown+30)){
        const line=div('cxLine'),left=div(''),right=div(''),g=groups.get(i.group)
        const level=i.min?'Lv. '+i.min+(i.max?'–'+i.max:'+'):''
        const alias=i.en===i.tw?'':tr(i.en,i.tw)
        showIcon(left,i)
        left.append(node('strong',tr(i.tw+(i.matched?'':'＊'),i.en)),note([alias,tr(...cats[i.category]),tr(i.base,i.baseEn),level].filter(Boolean).join(' · ')))
        if(i.en==="Pale Sovereign's Demand")left.append(button(tr('查看親和','Affinities'),affinity))
        right.append(node('b',tr(...probability[i.mode])+(i.rate==null?'':' '+i.rate+'%'),i.mode==='unknown'?'cxNote':'cxRate'),
          node('div',g?tr(g.tw,g.en):tr('世界掉落','World drop')))
        if(i.source)right.append(note(tr(i.source,i.sourceEn||i.source)))
        line.append(left,right)
        list.append(line)
        shown++
      }
      if(shown<rows.length){
        const next=button(tr('顯示更多','Show more'),()=>{next.remove();more()})
        list.append(next)
      }
    }
    if(!rows.length)list.append(note(tr('找不到符合條件的物品，請調整篩選。','No matching items. Try a different search.')))
    more()
  }
  bar.oninput=draw
  draw()
  return {query,source:group,category,draw}
}
function card(a){
  const body=div('cxCard'),steps=node('ol')
  body.append(node('strong',tr(a.alias,a.name)),note(tr(a.name+' · '+a.tag,a.tagEn)+' · '+a.id),
    note(tr('依符合標籤的裝備件數逐階取得。每件對同一條親和只計一次。','One step per equipped item with a matching modifier tag. Each item counts once per affinity.')))
  tr(a.steps,a.stepsEn).forEach((text,i)=>steps.append(node('li',text+(a.revised.includes(i)?' †':''))))
  body.append(steps)
  if(a.revised.length)body.append(note(tr('† 與上游文字中的數字不同，採 PoE2DB 快照。','† Numbers differ from upstream text. Using PoE2DB snapshot.')))
  return body
}
function affinities(box,data){
  const bar=div('cxBar'),query=input(tr('搜尋親和名稱或標籤','Search affinity or tag'))
  const tier=select([['',tr('全部階級','All tiers')],['lesser',tr('低階','Lesser')],['moderate',tr('中階','Moderate')],['greater',tr('高階','Greater')]])
  const grid=div('cxSplit'),list=div('cxList'),view=div('cxDetail'),count=note('')
  bar.append(query,field(tr('階級','Tier'),tier),count)
  grid.append(list,view)
  box.append(node('strong',tr('蒼白君主的號令（蒼白王諭） · 懸停或點選親和','Pale Sovereign’s Demand · Hover or select an affinity')),bar,grid,
    note('PoE2Lab '+data.meta.affinityVersion+' · '+tr('台服交易詞綴編號與英文名已核對，中文別名供搜尋。效果採 PoE2DB。','IDs and names checked against TW Trade. Effects from PoE2DB.')+' · '+data.meta.checked))
  function draw(){
    const q=query.value.toLowerCase().trim()
    const rows=data.affinities.filter(a=>(!tier.value||a.tier===tier.value)&&[a.id,a.tag,a.tagEn,a.alias,a.name].some(t=>t.toLowerCase().includes(q)))
    count.textContent=rows.length+' / '+data.affinities.length
    list.replaceChildren()
    list.scrollTop=0
    view.replaceChildren(note(tr('沒有相符親和。','No matching affinity.')))
    let prior
    for(const a of rows){
      const activate=()=>{
        if(prior===b)return
        prior?.classList.remove('cxOn')
        b.classList.add('cxOn')
        prior=b
        view.replaceChildren(card(a))
      }
      const b=button(tr(a.alias,a.name),activate)
      b.onmouseenter=b.onfocus=activate
      b.append(note(tr(a.name,a.tagEn)))
      list.append(b)
      if(!prior)activate()
    }
  }
  bar.oninput=draw
  draw()
}
const names={all:'全部',elemental:'元素',physical:'物理',fire:'火焰',cold:'冰冷',lightning:'閃電',chaos:'混沌',
  increased:'增加',reduced:'減少',more:'更多',less:'更少'}
const conditions={attack:['攻擊','Attack'],spell:['法術','Spell'],projectile:['投射物','Projectile'],melee:['近戰','Melee'],
  hit:['擊中','Hit'],area:['範圍','Area'],bow:['弓','Bow'],spear:['長矛','Spear'],sword:['劍','Sword'],axe:['斧','Axe'],mace:['錘','Mace'],
  one:['單手','One-handed'],two:['雙手','Two-handed'],stunned:['敵人重暈','Heavy stunned'],rare:['稀有或傳奇敵人','Rare or unique'],
  surrounded:['被包圍','Surrounded'],shape:['變形','Shapeshifted'],moving:['移動中','Moving'],shocked:['敵人感電','Shocked'],
  burning:['敵人燃燒','Burning'],frozen:['敵人冰凍','Frozen'],bleed:['敵人流血','Bleeding'],single:['附近僅一名稀有或傳奇敵人','Single rare or unique in presence']}
const label=k=>tr(names[k],k)
const kindName=k=>tr(names[k]+' '+k,k)
const cond=k=>tr(...conditions[k])
const describe=([scope,req,kind,n])=>[label(scope),...req.map(cond),kindName(kind)+' '+n+'%'].join(' · ')
const fmt=n=>n.toLocaleString('en',{maximumSignificantDigits:7})
function calculator(box,data,profile){
  const title=div('cxSummary'),body=div('cxList'),bar=div('cxBar')
  const base=input(tr('基礎傷害','Base damage'),'number'),type=select(types.map(k=>[k,label(k)]))
  base.min=0
  base.step='any'
  base.value='100'
  const model=data.meta
  const spec=profile?.spec&&!/<!|<\?/.test(profile.spec)?new DOMParser().parseFromString(profile.spec,'application/xml').documentElement:null
  const source=selectedTalents(data,profile,spec)
  const active=new Set(),tags=new Set()
  const custom=[]
  const restore=button(tr('帶入目前角色','Load active character'),()=>{
    active.clear()
    for(const id of source)active.add(id)
    custom.splice(0)
    refresh()
  })
  restore.disabled=!source
  bar.append(field(tr('基礎傷害','Base damage'),base),field(tr('傷害類型','Damage type'),type),restore,
    button(tr('清空詞綴','Clear modifiers'),()=>{active.clear();custom.splice(0);refresh()}))
  const status=source?profile.name+' · '+tr('武器組 ','Weapon set ')+profile.weapon+' · '+tr('可讀取節點 ','Recognized nodes ')+source.length+' / '+profile.nodes.length:
    tr('請先在換裝匯入含 1_0 天賦樹的 PoB 2 角色，亦可自行選擇節點。','Import a PoB 2 character with a 1_0 tree in Gear, or add nodes manually.')
  const checks=div('cxChecks')
  for(const key of Object.keys(conditions)){
    const ck=node('input'),wrap=node('label')
    ck.type='checkbox'
    ck.onchange=()=>{
      if(ck.checked)tags.add(key)
      else tags.delete(key)
      refresh()
    }
    wrap.append(ck,node('span',cond(key)))
    checks.append(wrap)
  }
  const add=div('cxBar'),scope=select(scopes.map(k=>[k,label(k)])),kind=select(kinds.map(k=>[k,kindName(k)]))
  const percent=input('%','number')
  percent.min='0'
  percent.step='any'
  percent.required=true
  kind.onchange=()=>percent.max=kind.value==='less'?'100':''
  add.append(field(tr('適用類型','Applies to'),scope),field(tr('乘區','Modifier'),kind),field('%',percent),
    button(tr('加入詞綴','Add modifier'),()=>{
      if(!percent.reportValidity())return
      custom.push([scope.value,[],kind.value,percent.valueAsNumber])
      percent.value=''
      refresh()
    }))
  const find=div('cxBar'),q=input(tr('節點編號、英文名或條件','ID, name or condition')),picker=select([])
  const insert=button(tr('加入節點','Add node'),()=>{
    if(picker.value){active.add(picker.value);refresh()}
  })
  const index=Object.entries(data.talents).map(([id,[name,mods]])=>[id,id+' '+name+' · '+mods.map(describe).join(' / ')])
  function options(){
    const text=q.value.toLowerCase().trim()
    choices(picker,index.filter(([id,t])=>!active.has(id)&&t.toLowerCase().includes(text)))
    insert.disabled=!picker.value
    picker.title=picker.value?picker.selectedOptions[0].text:''
  }
  picker.onchange=()=>picker.title=picker.selectedOptions[0].text
  q.oninput=options
  find.append(q,field(tr('天賦 · ','Passives · ')+index.length,picker),insert)
  const lines=div('cxLines')
  function refresh(){
    options()
    const mods=[],entries=[]
    for(const id of active){
      const [name,stats]=data.talents[id]
      entries.push([id+' '+name,stats,()=>active.delete(id)])
    }
    custom.forEach((stat,i)=>entries.push([tr('手動','Manual'),[stat],()=>custom.splice(i,1)]))
    for(const [,stats] of entries)mods.push(...stats)
    const result=damage(base.valueAsNumber,type.value,tags,mods)
    lines.replaceChildren()
    if(!result){
      title.textContent=tr('請檢查基礎值與倍率範圍。','Check the base value and multiplier range.')
      for(const [name,stats,remove] of entries)lines.append(button(name+' · '+stats.map(describe).join(' / ')+' ×',()=>{remove();refresh()}))
      return
    }
    title.replaceChildren(node('strong',label(type.value)+' · '+fmt(result.total)+'  (×'+fmt(result.multiplier)+')'),
      note(fmt(base.valueAsNumber)+' × (1 + '+fmt(result.increased)+'% increased) × '+fmt(result.more)+' more · '+tr('套用 ','Applied ')+result.rows.filter(r=>r.active).length+' / '+mods.length))
    let i=0
    for(const [name,stats,remove] of entries){
      const line=div('cxMod')
      const desc=div('')
      desc.append(node('b',name))
      for(const stat of stats){
        const r=result.rows[i++]
        const reason=r.active?tr('套用','Applied'):!r.matches?tr('類型不符','Type mismatch'):tr('尚缺 ','Missing ')+r.missing.map(cond).join(' / ')
        desc.append(node('div',describe(stat)+' · '+reason,r.active?'cxRate':'cxNote'))
      }
      line.append(desc,button(tr('移除','Remove'),()=>{remove();refresh()}))
      lines.append(line)
    }
  }
  base.oninput=type.onchange=refresh
  box.append(title,body)
  body.append(note(tr('單一傷害類型的倍率試算。增加與減少相加，更多與更少逐項相乘。只計所列固定詞綴，結果最低為零。未計暴擊、轉傷、敵方防禦、攻速與特殊覆寫，非完整 DPS。','Single-type estimate. Increased/reduced are additive. More/less multiply individually. Floor at zero. Only listed fixed modifiers count. Excludes crits, conversion, enemy mitigation, speed and overrides. Not full DPS.')),
    bar,note(status),node('strong',tr('只勾選本次適用條件','Select only applicable conditions')),checks,find,add,lines,
    note('Path of Building 2 v'+model.pob+' · '+model.tree+' · '+tr('帶入角色會重設本頁詞綴，原角色與 PoB 保持不變。','Loading replaces this list only. The original PoB and profile are unchanged.')))
  refresh()
}
function hints(state){
  const tip=div('cxTip')
  tip.translate=false
  tip.hidden=true
  tip.setAttribute('role','tooltip')
  let anchor
  function hide(){anchor=null;tip.hidden=true}
  async function display(event){
    const row=event.target.closest?.('.mod,.affixChoice')
    if(!row||state().game!==2)return
    const code=row.querySelector('.modInfo input')?.value||row.dataset.stat||''
    const opt=row.querySelector('.affixOption')?.selectedOptions[0]
    const text=[row.querySelector('.modInfo label span')?.textContent,opt?.textContent].join(' ')
    if(!/Affinity|親和/i.test(text)&&!/^explicit\.stat_(1867001943|2541588780|3850797892)\|/.test(code))return
    anchor=row
    try{
      const data=await loadCodex()
      if(anchor!==row||!row.isConnected||state().game!==2)return
      const a=findAffinity(data.affinities,opt?code.split('|')[0]+'|'+opt.value:code,text)
      if(!a)return hide()
      const host=row.closest('dialog')||document.body
      host.append(tip)
      tip.replaceChildren(card(a),note('PoE2Lab '+data.meta.affinityVersion+' · PoE2DB · '+data.meta.checked))
      tip.hidden=false
      const r=row.getBoundingClientRect()
      const x=r.left+Math.min(r.width/2,160),y=r.bottom+4
      tip.style.left=Math.max(6,Math.min(x,window.innerWidth-tip.offsetWidth-8))+'px'
      tip.style.top=Math.max(6,y+tip.offsetHeight>window.innerHeight?r.top-tip.offsetHeight-4:y)+'px'
    }catch{hide()}
  }
  for(const name of ['pointerover','focusin','change'])document.addEventListener(name,display)
  for(const name of ['pointerout','focusout'])document.addEventListener(name,e=>{
    if(anchor&&!anchor.contains(e.relatedTarget))hide()
  })
  document.addEventListener('scroll',hide,true)
  document.addEventListener('close',hide,true)
  window.addEventListener('resize',hide)
}
export function installCodex(state,gear){
  const trigger=$('openStarpath')
  const dialog=node('dialog')
  dialog.translate=false
  dialog.id='codex'
  dialog.setAttribute('aria-labelledby','cxHeading')
  const open=button('',start,'miniBtn')
  open.translate=false
  open.id='openCodex'
  open.setAttribute('aria-haspopup','dialog')
  open.setAttribute('aria-controls',dialog.id)
  function sync(){
    open.hidden=trigger.hidden
    open.textContent=tr('掉落與天賦','Drops & passives')
    const icon=trigger.querySelector('svg')
    if(icon)open.prepend(icon.cloneNode(true))
    if(open.hidden&&dialog.open)dialog.close()
  }
  new MutationObserver(sync).observe(trigger,{attributes:true,attributeFilter:['hidden']})
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  trigger.after(open)
  document.body.append(dialog)
  sync()
  hints(state)
  return start
  async function start(page=0){
    if(state().game!==2)return
    const heading=div('heading'),title=node('h2',tr('掉落與天賦','Drops & passives'))
    title.id='cxHeading'
    heading.append(title,button(tr('關閉','Close'),()=>dialog.close(),'link'))
    dialog.replaceChildren(heading,note(tr('載入本機圖鑑…','Loading local data…')))
    showDialog(dialog.id)
    const tabs=div('cxTabs'),pages=[]
    try{
      const data=await loadCodex()
      const [patch,snapshot]=await supplement()
      const [gems,prices]=await extraData()
      const extended=withDrops(expandDrops(data,patch),gems,state().db,prices.market)
      if(!dialog.open||!heading.isConnected)return
      const views=[b=>drops(b,extended,state,()=>choose(1)),b=>affinities(b,data),b=>calculator(b,data,gear.profile)]
      const labels=[tr('掉落圖鑑','Drops'),tr('親和','Affinities'),tr('傷害乘區','Damage')]
      if(!international){
        labels.push(tr('高價掉落','Valuable drops'))
        views.push(b=>valuables(b,extended,state,snapshot,prices))
      }
      const filtersByTab=[]
      let current
      function choose(i){
        pages.forEach((p,n)=>{
          p.hidden=n!==i
          tabs.children[n].setAttribute('aria-pressed',String(n===i))
        })
        if(!pages[i].childElementCount)filtersByTab[i]=views[i](pages[i])
        // 兩頁只共用名稱、來源與類別。機率、價位門檻和更新工作獨立。
        if(i===0||i===3){
          const next=filtersByTab[i]
          if(current&&current!==next){
            let changed=false
            for(const key of ['query','source','category']){
              const field=next[key],value=current[key].value
              if(field.value===value)continue
              field.value=value
              if(field.value!==value)field.value=''
              changed=true
            }
            if(changed)next.draw()
          }
          current=next
        }
      }
      for(const [i,t] of labels.entries()){
        const b=button(t,()=>choose(i))
        tabs.append(b)
        pages.push(div('cxPage'))
      }
      dialog.replaceChildren(heading,tabs,...pages)
      choose(Number.isInteger(page)&&pages[page]?page:0)
    }catch{
      dialog.replaceChildren(heading,note(tr('圖鑑資料載入失敗。','Could not open local data.')),button(tr('重試','Retry'),start))
    }
  }
}
