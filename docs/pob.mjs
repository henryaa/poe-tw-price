// 依匯入的配置重建兩份最小化 PoB 2 資料。沒有帳號、角色名稱、備註、檔案路徑或使用者腳本。
import {metric,round} from './equipment.mjs'
export const officialPob='https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.26.0'
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&apos;")
const numeric=(s,n=0)=>Number.isInteger(Number(s))&&Number(s)>=0&&Number(s)<1000000000?Number(s):n
const at=(el,name)=>el?.getAttribute(name)||''
const skillName=group=>group?.replace(/^〔停用〕/,'').split(' / ')[0].replace(/ Lv\.\d* Q\d*$/,'')||''
export function gemOptions(profile,db){
  return profile.skills.flatMap((group,index)=>{
    const name=skillName(group)
    if(!name||group.startsWith('〔停用〕'))return []
    return [[String(index+1),String(index+1)+' · '+(Object.hasOwn(db.names,name)?db.names[name]:name)]]
  })
}
function skillGroups(p){
  return p.skills.map(s=>{
    const enabled=!s.startsWith('〔停用〕')
    const gems=s.replace(/^〔停用〕/,'').split(' / ').map(entry=>{
      const m=entry.match(/^(〔停用〕)?(.{1,180}?) Lv\.(\d{0,3}) Q(\d{0,3})$/)
      if(!m)throw Error('技能格式不完整，請改用完整 PoB 2 匯出碼。')
      const name=m[2]
      const spec=/^(?:Support|Metadata\/|[A-Za-z]*Player$)/.test(name)&&!name.includes(' ')?'skillId':'nameSpec'
      return '<Gem '+spec+'="'+xml(name)+'" level="'+(numeric(m[3])||1)+'" quality="'+numeric(m[4])+'" enabled="'+(!m[1])+'"/>'
    })
    return '<Skill enabled="'+enabled+'" mainActiveSkill="1">'+gems.join('')+'</Skill>'
  }).join('')
}
export function prepareBuild(p,slot,a,b,group,db){
  if(!p||!p.items[slot])throw Error('需要目前使用的二代角色與該欄位的裝備資料。')
  if(!a?.engineItem||!b?.engineItem)throw Error('無法對應其中一件物品的英文底材，請改用完整 PoB 2 裝備文字。')
  if(!p.skills[Number(group)-1]||p.skills[Number(group)-1].startsWith('〔停用〕'))throw Error('請選擇啟用中的技能。')
  if(!p.spec||/<!|<\?/i.test(p.spec))throw Error('這份紀錄缺少可用的天賦配置。')
  const spec=new DOMParser().parseFromString(p.spec,'application/xml').documentElement
  if(spec.localName!=='Spec'||!/^([01]_[0-5])$/.test(p.tree)||!['0_1','0_2','0_3','0_4','0_5','1_0'].includes(p.tree))throw Error('無法辨識天賦樹版本，請更新角色。')
  if(!/^\d+$/.test(at(spec,'classInternalId')||at(spec,'classId')))throw Error('來源沒有角色職業編號。請改用原始 PoB 2 匯出碼。')
  if(slot.includes('Swap')&&p.weapon!=='II'||/^Weapon [12]$/.test(slot)&&p.weapon==='II')throw Error('這個欄位屬於非使用中的武器組。請切換至角色目前使用的欄位。')
  const warnings=[],attrs=[]
  for(const key of ['classInternalId','ascendancyInternalId','classId','ascendClassId','secondaryAscendClassId','masteryEffects']){
    const value=at(spec,key)
    if(value&&/^[a-zA-Z0-9_ ,{}\-]{1,4000}$/.test(value))attrs.push(key+'="'+xml(value)+'"')
  }
  const table=db?.trees?.[p.tree]
  const overridden=new Set([...spec.getElementsByTagName('VariantOverride')].map(e=>at(e,'nodeId')))
  let override=[...spec.getElementsByTagName('VariantOverride')].map(e=>
    '<VariantOverride nodeId="'+numeric(at(e,'nodeId'))+'" effectId="'+numeric(at(e,'effectId'))+'"/>').join('')
  let converted=0
  for(const e of spec.getElementsByTagName('Override')){
    const key=at(e,'nodeId'),icon=at(e,'icon'),variants=table?.variants?.[key]
    if(overridden.has(key))continue
    if(variants&&Object.hasOwn(variants,icon)&&p.nodes.includes(key)){
      override+='<VariantOverride nodeId="'+numeric(key)+'" effectId="'+numeric(variants[icon])+'"/>'
      converted++
    }else warnings.push('舊格式的天賦覆寫沒有唯一對照，已略過。')
  }
  for(const e of spec.getElementsByTagName('AttributeOverride')){
    const tags=['strNodes','dexNodes','intNodes'].map(k=>k+'="'+at(e,k).split(',').map(v=>v.trim()).filter(v=>/^\d+$/.test(v)&&p.nodes.includes(v)).join(',')+'"')
    override+='<AttributeOverride '+tags.join(' ')+'/>'
    if(e.children.length)warnings.push('特殊屬性覆寫尚未支援。')
  }
  let sets=''
  for(const n of [1,2]){
    const nodes=at(spec.getElementsByTagName('WeaponSet'+n)[0],'nodes')
    if(nodes&&/^[0-9, ]+$/.test(nodes))sets+='<WeaponSet'+n+' nodes="'+nodes+'"/>'
  }
  const slots=[],sockets=[],entries=[]
  const free=(table?.sockets||[]).filter(id=>p.nodes.includes(id)&&!p.items['天賦珠寶 '+id])
  let target=0,correctedSlot=slot
  for(const [key,text] of Object.entries(p.items)){
    let socket=key.startsWith('天賦珠寶 ')?Number(key.split(' ')[1]):null
    if(socket===0&&free.length===1){
      socket=Number(free[0])
      if(key===slot)correctedSlot='天賦珠寶 '+socket
      warnings.push('珠寶編號為 0，依唯一已點且空出的插槽 '+socket+' 推定，請核對。')
    }
    if(socket!=null&&(!socket||!p.nodes.includes(String(socket)))){
      warnings.push('有珠寶沒有可核對的已點插槽，已略過。');continue
    }
    if(!/^(?:Weapon [12](?: Swap)?|Helmet|Body Armour|Gloves|Boots|Amulet|Ring [123]|Belt|Flask [1-5]|Charm [1-5]|天賦珠寶 \d+)$/.test(key))continue
    const id=entries.length+1
    if(key===slot)target=id
    entries.push(text)
    if(socket!=null)sockets.push('<Socket nodeId="'+socket+'" itemId="'+id+'"/>')
    else slots.push('<Slot name="'+key+'" itemId="'+id+'"/>')
  }
  if(!target)throw Error('這個裝備欄位缺少可用插槽。')
  const skills=skillGroups(p)
  const tree='<Tree activeSpec="1"><Spec treeVersion="'+p.tree+'" nodes="'+p.nodes.join(',')+'" '+attrs.join(' ')+'>'+
    '<Sockets>'+sockets.join('')+'</Sockets><Overrides>'+override+'</Overrides>'+sets+'</Spec></Tree>'
  const compile=g=>{
    const rows=entries.map((entry,i)=>{
      const text=i===target-1?g.engineItem:entry
      if(!/^Rarity:\s*(?:RARE|UNIQUE|NORMAL|MAGIC|RELIC)\s*[\r\n]/i.test(text)||text.length>16000)throw Error('PoB 2 裝備格式不完整，請重新匯入。')
      return '<Item id="'+(i+1)+'">\n'+xml(text)+'\n</Item>'
    })
    return '<PathOfBuilding2><Build level="'+p.level+'" targetVersion="0_1" mainSocketGroup="'+Number(group)+'"/>'+
      '<Items activeItemSet="1">'+rows.join('')+'<ItemSet id="1" useSecondWeaponSet="'+(p.weapon==='II')+'">'+slots.join('')+'</ItemSet></Items>'+
      '<Skills activeSkillSet="1"><SkillSet id="1">'+skills+'</SkillSet></Skills>'+tree+'</PathOfBuilding2>'
  }
  for(const g of [a,b]){
    if(g.unmapped?.length)warnings.push(g.name+' 有 '+g.unmapped.length+' 行未能轉換　'+g.unmapped.slice(0,3).join('、'))
    if(g.qualityUnknown)warnings.push(g.name+' 沒有明示品質，請核對遊戲面板。')
  }
  const before=compile(a),after=compile(b)
  if(before.length>450000||after.length>450000||before.length+after.length>800000)throw Error('角色資料太大，請簡化裝備與技能。')
  return {before,after,warnings:[...new Set(warnings)],converted,skill:skillName(p.skills[Number(group)-1]),itemCount:entries.length,slot:correctedSlot,nodeCount:p.nodes.length}
}
const summary=[['TotalDPS','技能 DPS'],['CombinedDPS','合併 DPS'],['AverageDamage','平均傷害'],['Speed','每秒出手'],['HitChance','命中率','%'],['CritChance','暴擊率','%'],
  ['Life','最大生命'],['EnergyShield','能量護盾'],['Mana','最大魔力'],['Spirit','精魂'],['Armour','護甲'],['Evasion','閃避'],['Ward','保護'],
  ['FireResist','火焰抗性','%'],['ColdResist','冰冷抗性','%'],['LightningResist','閃電抗性','%'],['ChaosResist','混沌抗性','%'],
  ['BlockChance','格擋率','%'],['SpellBlockChance','法術格擋率','%'],['TotalEHP','有效生命'],
  ['PhysicalMaximumHitTaken','物理最大承傷'],['FireMaximumHitTaken','火焰最大承傷'],['ColdMaximumHitTaken','冰冷最大承傷'],
  ['LightningMaximumHitTaken','閃電最大承傷'],['ChaosMaximumHitTaken','混沌最大承傷'],['Str','力量'],['Dex','敏捷'],['Int','智慧']]
export function engineSummary(response,request,a,b){
  const x=response?.before,y=response?.after
  if(!x?.Life||!y?.Life||!x.count||!y.count)throw Error('引擎沒有回傳完整角色資料。')
  const warnings=request.warnings.slice()
  const invalidSkill=x.skill!==y.skill||!x.skill||x.skill==='Default Attack'&&!/^(Default Attack|Basic Attack)$/i.test(request.skill)
  if(invalidSkill)warnings.push('選定的技能未在前後兩份配置同時生效，已隱藏攻擊數值。')
  else if(x.skill!==request.skill)warnings.push('實際運算主技能為 '+x.skill+'，請確認選取的技能組。')
  const gearKey=request.slot.replace('天賦珠寶 ','Jewel ')
  for(const [role,gear,name] of [[x,a,'現裝'],[y,b,'候選']]){
    if(!role.items?.[gearKey])throw Error(name+'未被引擎裝上，請確認英文底材與插槽。')
    const own=role.items[gearKey]
    if(role.gearCount!==request.itemCount)warnings.push(name+'引擎裝備 '+role.gearCount+' 件，來源有 '+request.itemCount+' 件。')
    if(role.unknown)warnings.push(name+'全身有 '+role.unknown+' 行未被引擎完整解析。')
    for(const [k,label] of [['dps','武器 DPS'],['armour','護甲'],['evasion','閃避'],['es','能量護盾']]){
      const observed=gear.stats[k],computed=own[k]
      if(observed>0&&(!Number.isFinite(computed)||Math.abs(computed-observed)>.02)){
        warnings.push(name+label+'不一致，面板 '+round(observed,3)+'、引擎 '+(Number.isFinite(computed)?round(computed,3):'未提供')+'。')
      }
    }
  }
  const rows=[]
  for(const [key,label,unit] of summary){
    if(invalidSkill&&['TotalDPS','CombinedDPS','AverageDamage','Speed','HitChance','CritChance'].includes(key))continue
    if(!Number.isFinite(x[key])||!Number.isFinite(y[key])||!x[key]&&!y[key])continue
    if(key==='CombinedDPS'&&x[key]===x.TotalDPS&&y[key]===y.TotalDPS)continue
    rows.push(metric(key,label,round(x[key],3),round(y[key],3),unit))
  }
  return {skill:invalidSkill?'僅比較角色防禦':x.skill,rows,warnings:[...new Set(warnings)],count:x.count,gearCount:x.gearCount}
}
