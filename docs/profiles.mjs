// 本機解析靈鑑及 PoB 2。只保留呈現角色與比較裝備所需的欄位。
const maxSize=6000000
const limited=(value,n=90)=>typeof value==='string'?value.trim().slice(0,n):''
const finite=x=>x!==''&&x!=null&&Number.isFinite(Number(x))
const labels={'Weapon 1':'主手','Weapon 2':'副手／箭袋','Weapon 1 Swap':'備用主手','Weapon 2 Swap':'備用副手',
  'Helmet':'頭盔','Body Armour':'胸甲','Boots':'鞋子','Gloves':'手套','Belt':'腰帶','Amulet':'項鍊',
  'Ring 1':'戒指一','Ring 2':'戒指二','Ring 3':'戒指三','Quiver':'箭袋','Jewel':'珠寶','Other':'其他裝備'}
export const slotNames=labels
export const slotLabel=key=>Object.hasOwn(labels,key)?labels[key]:key.replace(/^Charm /,'護符 ').replace(/^Flask /,'藥劑 ').replace(/^Jewel /,'天賦珠寶 ')
export const statNames={Life:'生命',EnergyShield:'能量護盾',Mana:'魔力',Armour:'護甲',Evasion:'閃避',Ward:'保護',
 FireResist:'火焰抗性',ColdResist:'冰冷抗性',LightningResist:'閃電抗性',ChaosResist:'混沌抗性',
 FireResistOverCap:'火焰溢出',ColdResistOverCap:'冰冷溢出',LightningResistOverCap:'閃電溢出',ChaosResistOverCap:'混沌溢出',
 FireResistMax:'最大火抗',ColdResistMax:'最大冰抗',LightningResistMax:'最大電抗',ChaosResistMax:'最大混抗',
 Str:'力量',Dex:'敏捷',Int:'智慧',TotalDPS:'技能 DPS',CombinedDPS:'合併 DPS',FullDPS:'全技能 DPS',
 AverageDamage:'平均傷害',TotalEHP:'有效生命',BlockChance:'格擋率',MeleeEvadeChance:'近戰閃避率'}
export function characterName(input){
  let n=input.trim()
  if(/^https:/i.test(n)){
    let u
    try{u=new URL(n)}catch{}
    if(u?.origin!=='https://poe2db.tw'||u.username||u.password||!/^\/(?:tw|us)\/poe_build$/.test(u.pathname))throw Error('請輸入角色名稱或編年史的公開配裝連結。')
    n=u.searchParams.get('name')?.trim()||''
  }
  if(!/^[\p{L}\p{M}\p{N}_ -]{1,64}$/u.test(n))throw Error('請填角色名稱，勿填帳號、密碼或登入資訊。')
  return n
}
function cleanEquipment(text){
  if(typeof text!=='string'||text.length>16000)throw Error('裝備內容不完整或過長。')
  return text.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!/^(Unique ID|Note|Account|備註|帳號)\s*[:：]/i.test(s)).join('\n')
}
export function normalizeProfile(raw){
  const role=raw?.Role
  if(!role||!role.Equipment||Array.isArray(role.Equipment)||!Array.isArray(role.Skills))throw Error('請使用靈鑑的角色紀錄 JSON，或匯入 PoB 2。')
  const name=characterName(limited(role.Name,64))
  const level=Number(role.Level),league=limited(role.League),cls=limited(role.Class)
  const items=Object.create(null),stats={}
  const eq=Object.entries(role.Equipment)
  if(!Number.isInteger(level)||level<1||level>100||!eq.length||eq.length>100||role.Skills.length>80)throw Error('裝備、技能或等級不完整。')
  for(const [slot,value] of eq){
    if(!/^(?:Weapon [12](?: Swap)?|Body Armour|Helmet|Gloves|Boots|Belt|Amulet|Ring [1-3]|Quiver|Flask [1-5]|Charm [1-5]|(?:天賦珠寶|Jewel) \d+|Relic|Trinket|Weapon [12] Swap \d+)$/u.test(slot))continue
    const text=cleanEquipment(value)
    if(!/^(Rarity|稀有度)\s*[:：]/i.test(text)||text.split('\n').length<2)throw Error('裝備內容不完整，已保留原有紀錄。')
    items[slot.replace(/^Jewel /,'天賦珠寶 ')]=text
  }
  const skills=role.Skills.map(s=>limited(s,1800)).filter(Boolean)
  const rawNodes=limited(role.Nodes,40000).split(',').map(s=>s.trim()).filter(Boolean)
  if(rawNodes.some(s=>!/^\d{1,10}$/.test(s)))throw Error('天賦節點格式有誤。')
  const nodes=[...new Set(rawNodes)]
  if(!nodes.length||nodes.length>1500||!skills.length||!Object.keys(items).length)throw Error('缺少實際已配置的天賦、技能或裝備，已保留原有紀錄。')
  for(const key of Object.keys(statNames)){
    const val=role.Stats?.[key]
    if(finite(val)&&Math.abs(Number(val))<1e15)stats[key]=Number(val)
  }
  const sourceTime=limited(raw.SiteTime,30)
  if(sourceTime&&!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(sourceTime))throw Error('來源時間格式不正確。')
  const checked=limited(raw.Checked,55)
  const stamp=checked&&Number.isFinite(Date.parse(checked))?new Date(checked).toISOString():''
  const weapon=role.WeaponSet==='II'?'II':'I'
  const tree=limited(role.Tree,24)
  const spec=limited(role.Spec,70000)
  const activeSkill=limited(role.ActiveSkill,160)
  const source=raw.kind==='public'?'編年史':raw.kind==='pob'?'PoB 2':'靈鑑'
  const received=new Date().toISOString()
  const key=JSON.stringify([name,league])
  return {key,name,level,league,cls,items,skills,nodes,tree,spec,weapon,stats,source,sourceTime,checked:stamp,received,activeSkill}
}
const sorted=o=>Object.keys(o).sort().map(k=>[k,o[k]])
export function changes(old,profile){
  if(!old)return ['首次匯入']
  if(old.name!==profile.name||old.league!==profile.league)throw Error('不同角色或聯盟不能覆寫。')
  if(profile.level<old.level)throw Error('角色等級低於先前紀錄，已保留較新資料。')
  if(old.sourceTime&&profile.sourceTime&&old.sourceTime>profile.sourceTime)throw Error('來源比已儲存的版本舊，已保留較新資料。')
  if(!profile.sourceTime&&!old.sourceTime&&old.checked&&profile.checked&&old.checked>profile.checked)throw Error('本機紀錄比目前版本舊。')
  const diff=[]
  for(const slot of new Set([...Object.keys(old.items),...Object.keys(profile.items)])){
    if(old.items[slot]!==profile.items[slot])diff.push(slotLabel(slot))
  }
  if(old.level!==profile.level)diff.push('等級 '+old.level+' → '+profile.level)
  if(old.cls!==profile.cls)diff.push('職業')
  if(old.weapon!==profile.weapon)diff.push('武器組')
  if(JSON.stringify(old.skills)!==JSON.stringify(profile.skills)||old.activeSkill!==profile.activeSkill)diff.push('技能')
  if([...old.nodes].sort().join()!==[...profile.nodes].sort().join()||old.tree!==profile.tree||old.spec!==profile.spec)diff.push('天賦')
  if(JSON.stringify(sorted(old.stats))!==JSON.stringify(sorted(profile.stats)))diff.push('角色面板')
  return diff
}
async function unpack(input){
  const raw=input.trim()
  if(!raw||raw.length>maxSize)throw Error('請使用 6 MB 以內的角色檔。')
  if(/^[<{]/.test(raw))return raw
  if(!/^[A-Za-z0-9+/_=-]+$/.test(raw))throw Error('請貼上完整 PoB 2 匯出碼，或選擇 XML、靈鑑 JSON。')
  if(!globalThis.DecompressionStream)throw Error('瀏覽器無法解壓縮，請改用 XML 或靈鑑 JSON。')
  let reader
  try{
    const bytes=Uint8Array.from(atob(raw.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
    reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const dec=new TextDecoder('utf-8',{fatal:true})
    let total=0,xml=''
    while(true){
      const {value,done}=await reader.read()
      if(done)break
      total+=value.byteLength
      if(total>maxSize){await reader.cancel();throw Error('過長')}
      xml+=dec.decode(value,{stream:true})
    }
    return (xml+dec.decode()).trim()
  }catch{throw Error('匯出碼無法解壓縮或內容超過 6 MB，請重新匯出。')}
  finally{reader?.releaseLock()}
}
function decodeXml(xml,meta){
  if(!/^(?:<\?xml[^>]*>\s*)?<PathOfBuilding2\b/i.test(xml)||/<!(?:DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(xml))throw Error('請使用 PoB 2 的 XML 或匯出碼。')
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.documentElement.nodeName!=='PathOfBuilding2'||doc.getElementsByTagName('parsererror').length)throw Error('無法解析 PoB 2 角色檔。')
  const el=(root,key)=>[...root?.children||[]].filter(c=>c.localName===key)
  const top=k=>el(doc.documentElement,k)[0]
  const attr=(v,k)=>v?.getAttribute(k)||''
  const active=(parent,key)=>{
    const src=top(parent),id=attr(src,'active'+key),rows=el(src,key)
    if(!rows.length)return src
    if(!id)return rows[0]
    const choice=rows.find(r=>attr(r,'id')===id)||(key==='Spec'?rows[Number(id)-1]:null)
    if(!choice)throw Error('找不到目前使用的裝備、技能或天賦組。')
    return choice
  }
  const build=top('Build'),set=active('Items','ItemSet'),skills=active('Skills','SkillSet'),spec=active('Tree','Spec')
  const byId=new Map(el(top('Items'),'Item').map(i=>[attr(i,'id'),i.textContent]))
  const Equipment=Object.create(null),Stats={}
  const save=(name,id)=>{
    if(!id||id==='0')return
    if(!byId.has(id))throw Error('角色檔引用了不存在的裝備。')
    let key=name,n=1
    while(Object.hasOwn(Equipment,key))key=name+' '+(++n)
    Equipment[key]=byId.get(id)
  }
  for(const slot of el(set,'Slot'))save(attr(slot,'name'),attr(slot,'itemId'))
  for(const sock of spec?.getElementsByTagName('Socket')||[])save('天賦珠寶 '+attr(sock,'nodeId'),attr(sock,'itemId'))
  for(const v of el(build,'PlayerStat')){
    const key=attr(v,'stat')
    if(Object.hasOwn(statNames,key))Stats[key]=attr(v,'value')
  }
  const Skills=el(skills,'Skill').map(s=>(attr(s,'enabled')==='false'?'〔停用〕':'')+el(s,'Gem').map(g=>
    (attr(g,'enabled')==='false'?'〔停用〕':'')+(attr(g,'nameSpec')||attr(g,'skillId'))+' Lv.'+attr(g,'level')+' Q'+attr(g,'quality')).join(' / '))
  const main=Number(attr(build,'mainSocketGroup'))
  const role={Name:meta.name||attr(build,'characterName')||'本機角色',Class:meta.cls||[attr(build,'className'),attr(build,'ascendClassName')].filter(Boolean).join(' '),
    League:meta.league||attr(build,'league'),Level:attr(build,'level'),WeaponSet:attr(set,'useSecondWeaponSet')==='true'?'II':'I',
    Nodes:attr(spec,'nodes'),Tree:attr(spec,'treeVersion'),Spec:spec?new XMLSerializer().serializeToString(spec):'',
    Equipment,Skills,Stats,ActiveSkill:main>0?Skills[main-1]?.split(' / ')[0]:''}
  return normalizeProfile({Role:role,SiteTime:meta.time||'',kind:meta.mode==='public'?'public':'pob'})
}
export async function parseProfile(input,meta={}){
  const raw=await unpack(input)
  if(raw.startsWith('{')){
    let data
    try{data=JSON.parse(raw)}catch{throw Error('無法讀取靈鑑 JSON。')}
    return normalizeProfile({Role:data.Role,SiteTime:data.SiteTime,Checked:data.Checked})
  }
  return decodeXml(raw,meta)
}

export function archiveRole(prev,next){
  const updates=changes(prev?.last,next)
  const history=[...prev?.history||[]]
  const last={...next,changes:updates.length?updates:(prev?.last?.changes||[])}
  if(updates.length)history.unshift(last)
  return {key:next.key,last,history:history.slice(0,40)}
}
export const roleTime=p=>p.sourceTime||localDisplay(p.checked||p.received)
function localDisplay(text){
  const d=new Date(text)
  if(!Number.isFinite(d.getTime()))return ''
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19).replace('T',' ')
}
export function mergeHistory(archive,records){
  if(!archive||!Array.isArray(records)||!records.length)throw Error('目前角色沒有可載入的舊快照。')
  const last=archive.last
  const valid=records.filter(p=>p.key===last.key&&p.name===last.name&&p.league===last.league&&p.level<=last.level&&
    (p.sourceTime&&last.sourceTime?p.sourceTime<=last.sourceTime:p.checked&&last.checked&&p.checked<=last.checked))
  if(!valid.length)throw Error('沒有符合角色、聯盟和時間的歷史快照，請先更新靈鑑現裝。')
  const sorted=[last,...archive.history,...valid].sort((a,b)=>roleTime(b).localeCompare(roleTime(a)))
  const merged=[]
  for(const item of sorted){
    if(merged.length===40)break
    const newer=merged[merged.length-1]
    if(newer){
      if(newer.level<item.level)continue
      const diff=changes(item,newer)
      if(!diff.length)continue
      newer.changes=diff
    }
    merged.push({...item,changes:['最早保留紀錄']})
  }
  return {key:last.key,last:{...last,changes:merged[0].changes},history:merged}
}
export function localRoles(action,key,value){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('xingheng.tw.roles',1)
    open.onupgradeneeded=()=>open.result.createObjectStore('roles',{keyPath:'key'})
    open.onblocked=open.onerror=()=>reject(Error('無法開啟本機角色紀錄。'))
    open.onsuccess=()=>{
      const db=open.result
      try{
        const tx=db.transaction('roles',action==='list'?'readonly':'readwrite')
        const table=tx.objectStore('roles')
        let answer,failure
        if(action==='list'){
          const r=table.getAll()
          r.onsuccess=()=>{answer=r.result}
        }else if(action==='remove')table.delete(key)
        else{
          const q=table.get(key)
          q.onsuccess=()=>{
            try{
              const result=action==='history'?mergeHistory(q.result,value):archiveRole(q.result,value)
              answer=result
              table.put(result)
            }catch(e){failure=e;tx.abort()}
          }
        }
        tx.oncomplete=()=>{db.close();resolve(answer)}
        tx.onabort=()=>{db.close();reject(failure||Error('角色紀錄未寫入，請檢查本機空間。'))}
      }catch(e){db.close();reject(e)}
    }
  })
}
