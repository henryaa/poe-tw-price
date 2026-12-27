/** 離線比對兩份官方 PoE 2 stats，僅將已存在本機的文案寫入索引。
 * node tools/affix-atlas.mjs tw.json en.json YYYY-MM-DD [output]
 */
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {affixIndex} from '../docs/affixes.mjs'
import {catalog} from '../docs/core.mjs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const rules={
  攻擊:/攻擊|近戰|猛擊|打擊技能/,
  法術:/法術|施法|施放速度/,
  元素:/元素|火焰|冰冷|閃電|火焰抗性|點燃|冰凍|感電/,
  物理:/物[理裡]|流血|穿刺/,
  混沌:/混沌/,
  防禦:/防禦|護甲|閃避|能量護盾|格擋|偏斜|守護技能/,
  抗性:/抗性/,
  生命魔力:/生命|魔力/,
  屬性:/力量|敏捷|智慧|能力值|全能力|全屬性/,
  速度:/速度|加速|減速/,
  暴擊:/[暴爆]擊/,
  召喚:/召喚物|召喚生物|骷髏|魔像/,
  投射物:/投射物|箭矢/,
  持續傷害:/持續傷害|每秒受到|每秒造成/,
  技能:/技能|寶石等級/,
  藥劑護符:/藥劑|護符/,
  精魂:/精魂/,
  地圖與碑牌:/地圖|換界石|引路石|碑牌|Map contains|in Map\b|Waystone/,
  珠寶:/珠寶|範圍內的?小型天賦/,
  異常狀態:/異常狀態|中毒|點燃|流血|感電|冰凍|冰緩|觸電/,
  掉落:/物品稀有度|物品數量|掉落|掉寶/,
  天賦:/^配置|天賦/,
  傷害:/傷害/,
  詛咒:/詛咒/,
  命中:/命中值|命中率|無法被閃避/,
  暈眩:/暈眩|重暈/,
  充能:/充能|暴擊球|耐力球|狂怒球/,
  範圍:/範圍效果|效果範圍/,
  回復:/恢復|回復|偷取|回充|再生/,
  插槽:/插槽|鑲嵌/,
  格擋:/格擋/,
  武器:/武器|弓類|弓箭|長矛|匕首|長杖|法杖|權杖|十字弓|箭袋|近戰武器/,

}
function classify(text){
  // 主題只描述相關字義，不能用來推斷可出現的部位、詞綴來源或階級。
  if(/^配置/.test(text))return 1<<Object.keys(rules).indexOf('天賦')
  return Object.values(rules).reduce((bits,re,i)=>re.test(text)?bits|(1<<i):bits,0)
}
const json=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
function parse(file,tw){
  const groups=json(file).result
  const first=groups.find(g=>g.entries[0]?.type==='pseudo')
  assert.equal(first?.label,tw?'偽屬性':'Pseudo','請確認台服繁中與國際服英文的來源及順序')
  assert(groups.some(g=>g.entries.some(e=>e.type==='desecrated')))
  const rows=new Map()
  for(const {entries} of groups)for(const {id,type,text,option} of entries){
    assert(id.startsWith((type==='augment'?'rune':type)+'.')&&text&&!option,'不支援的交易格式 '+id)
    if(!rows.has(id))rows.set(id,new Set())
    rows.get(id).add(text)
  }
  return rows
}
export function build(twFile,enFile,date,out){
  assert(/^\d{4}-\d{2}-\d{2}$/.test(date))
  const tw=parse(twFile,true),en=parse(enFile,false)
  assert(tw.size>6500&&en.size>tw.size&&[...tw.keys()].filter(id=>en.has(id)).length>tw.size*.95)
  const data=json(new URL('../docs/data/poe2.json',import.meta.url))
  const local=json(new URL('../docs/data/poe2-en.json',import.meta.url)).stats
  const index=affixIndex(catalog(data).trade)
  const names=new Set([...Object.keys(data.stats),...data.tradeExtra.map(r=>r[1]),...Object.values(data.season).flat().map(r=>r[1])])
  assert(Object.keys(rules).length<=32)
  const old=existsSync(out)?json(out):null
  const previous=old?.entries||{}
  const entries={},pending=[],changed=[],topics=Object.keys(rules)
  const maps=new Set(data.season.maps.map(r=>r[0]))
  for(const [id,labels] of tw){
    const english=en.get(id)?.has(local[id])?local[id]:''
    const text=[...labels].find(t=>names.has(t)&&/[\u3400-\u9fff]/.test(t))
    const extra=index.byId.has(id)?'':text||english
    if(!index.byId.has(id)&&!extra)pending.push(id)
    const mask=[...labels].reduce((m,s)=>m|classify(s),maps.has(id)?1<<topics.indexOf('地圖與碑牌'):0)
    const item=[mask,english,extra,!!text]
    if(JSON.stringify(previous[id])===JSON.stringify(item))entries[id]=previous[id]
    else {changed.push(id);entries[id]=item}
  }
  const hashes=[twFile,enFile].map(f=>createHash('sha256').update(readFileSync(f)).digest('hex'))
  const atlas={version:'1.0',date,realm:'tw',hashes,topics,entries,pending}
  const retired=Object.keys(previous).filter(id=>!tw.has(id))
  console.log({ids:tw.size,local:index.byId.size,changed:changed.length,retired:retired.length,pending})
  if(retired.length)console.log('停用',retired)
  if(changed.length&&changed.length<100)console.log('變更',changed)
  if(JSON.stringify(old)!==JSON.stringify(atlas))writeFileSync(out,JSON.stringify(atlas)+'\n')
}
if(process.argv[1]===fileURLToPath(import.meta.url))build(...process.argv.slice(2,5),process.argv[5]||new URL('../docs/data/affix-tw.json',import.meta.url))
