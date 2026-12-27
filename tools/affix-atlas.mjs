/** 離線比對兩份官方 PoE 2 stats，按台服完整 ID 核對，保留本機文案並增補缺漏。
 * node tools/affix-atlas.mjs tw.json en.json YYYY-MM-DD [output]
 */
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {affixIndex} from '../docs/affixes.mjs'
import {catalog} from '../docs/core.mjs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const rules={
  攻擊:/攻擊|近戰|猛擊|重擊|打擊|射擊|連擊/,
  法術:/法術|施法|施放速度/,
  元素:/元素|火焰|冰冷|閃電|火焰抗性|點燃|冰凍|感電/,
  物理:/物[理裡]|流血|穿刺/,
  混沌:/混沌/,
  防禦:/防禦|護甲|閃避|能量護盾|格擋|偏斜|守護|符文保護|魔法護盾|破甲|Runic Ward/,
  抗性:/抗性/,
  生命魔力:/生命|魔力|貧血|滿血|Life Recovery/,
  屬性:/力量|敏捷|智慧|能力值|全能力|全屬性/,
  速度:/速度|加速|減速/,
  暴擊:/[暴爆]擊/,
  召喚:/召喚物|召喚生物|骷髏|魔像/,
  投射物:/投射物|箭矢/,
  持續傷害:/持續傷害|每秒受到|每秒造成/,
  技能:/技能|寶石等級/,
  藥劑護符:/藥劑|護符|Flasks/,
  精魂:/精魂/,
  地圖與碑牌:/地圖|換界石|引路石|碑牌|Map contains|in Map\b|Waystone/,
  珠寶:/珠寶|範圍內的?小型天賦/,
  異常狀態:/異常狀態|中毒|點燃|流血|感電|冰凍|冰緩|觸電/,
  掉落:/物品稀有度|物品數量|掉落|掉寶/,
  天賦:/^配置|天賦/,
  傷害:/傷害/,
  詛咒:/詛咒/,
  命中:/命中值|命中率|無法被閃避|必定擊中|命中懲罰/,
  暈眩:/暈眩|重暈/,
  充能:/充能|暴擊球|耐力球|狂怒球|能量球/,
  範圍:/範圍效果|效果範圍|照亮範圍|範圍升級|升級範圍|半徑/,
  回復:/恢復|回復|偷取|回充|再生/,
  插槽:/插槽|鑲嵌/,
  格擋:/格擋/,
  武器:/武器|弓類|弓箭|長矛|匕首|長杖|法杖|權杖|十字弓|箭袋|弩箭|裝填|彈藥|主手|副手|雙手斧/,
  詞綴與製作:/前綴|後綴|詞綴|[汙污]染|腐化時|兩個附魔|催化劑|品質|滴注|熔爐標記|鮮血標記/,
  裝備限制與加成:/戒指|項鍊|胸甲|裝備|無法使用|不能使用|Cannot be applied/,
  盛怒與戰吼:/盛怒|戰吼|暴怒|鬥旗|榮耀|英勇/,
  控場:/釘身|擊退|禁錮|癱瘓|目眩|誘捕|阻礙|致盲|驚嚇|驚恐|緩速|減緩/,
  減益:/減益|凋零|腐蝕|深淵耗損|易燃|威嚇|曝曬|暴露|印記|致盲|受招架|卸防姿態|壓碎|腐化之血|濕透/,
  增益:/增益|猛攻|秘能波動|不潔之力|流順之風|強化|賦能|附身|灌注|奉獻|神性|神殿的效果|幽影|統治者/,
  擊中與擊殺:/擊中|擊殺|撲殺|殺死|致命一擊|反擊|死亡|粉碎|穿透一個目標|招架|伏擊/,
  移動與變形:/移動|衝刺|翻滾|靜止|潛行|變形|型態|傳送|移速/,
  觸發與使用:/觸發|使用時|無法被手動使用|時使用|啟動第二次|再次武裝|期間保持啟用|幻化時|再次施放/,
  圖騰與陷阱:/圖騰|陷阱|砲塔|危險/,
  存在與友方:/存在範圍|存在中|友方|盟友|被包圍/,
  地面與痕跡:/地面|痕跡|雲煙|裂縫|沙盤|植物|餘震/,
  屍體與靈魂:/屍體|殭屍|吞噬.*靈魂|之魂附身|死神之觸/,
  試煉與聖域:/試煉|榮譽|聖水|決心護盾|災魘先鋒|奧瑞厄斯幣|恩惠|苦痛$|決心輕減|魔遺|商人有|販售價格|鑰匙|失去決心/,
  經驗與獎勵:/經驗|獎勵|箱子|保險箱|寶箱|金幣|聖物|販售價格/,
  區域事件:/探險|深淵(?!耗損)|裂痕|譫妄|神殿|遺跡|維里西姆|祭祀|保險箱|Romira|Hunting Grounds|Wildwood|Map contains/,
  事件標記:/熔爐標記|鮮血標記|深淵領主印記/,
  親和:/^賦予[低中高]階.+親和$/,
  遺產:/之遺$/,
  資源與層數:/最大黑暗|能量產生|層數|消耗效用|保留效用|神性|最大盛怒|#層|#最大|#幽影上限|#易爆|獲得易爆|每秒獲得|失去所有|消耗.*層/,
  具名效果:/^(?:你被血浸|威宏史觀|蠻野|額外鮮血|符文湧動|神聖翱翔|盟群領袖|更多鮮血|你擁有處刑者|噬魂者|旅行者|渡鴉所觸|Hulking Form|美德的|緊急援助|滿飾|每#秒獲得1層利維坦鱗片)$/,
  特殊技能效果:/疾風刀刃|沙埋|埋藏之刃|荊棘|符文之父|擲彈|風暴之鐘|無畏突刺|傀儡大師|沙盤|德魯伊之賦|飛掠之石|山巔甦醒|幻化狂舞/,
}
// 台服只提供英文的詞目。繁中是星衡搜尋提示，不用於物品自動辨識。
const hints=new Map([
  ['DNT-UNUSED','未使用 · 藥劑生命回復改為套用至符文保護'],
  ['Hulking Form','巨人體型'],['Heartstopper','心跳停止'],['Oasis','綠洲'],
  ['Conduit','導體'],['Bulwark','壁壘'],['Cannot be applied to Hunting Grounds','無法套用至狩獵場'],
  ['Map contains The Crimson Wildwood','地圖含有緋紅密林'],
  ['Map contains Xilozoma','地圖含有巨口獸 Xilozoma 與元素野獸群'],
  ['Map contains The Sandstrider','地圖含有踏沙者與水生變異怪物群'],
  ['Contains an additional Shrine to Romira','額外一座 Romira 神殿'],
  ['Summoning Circles are bent','召喚法陣受 Romira 支配']
])
function classify(text,id,maps){
  if(/\.stat_3831171903\|/.test(id)||/^(?:苦痛靈曲|烈士意志|堅鐵之力|鋼鐵意志|霸體|狂熱者的誓言|祭血術|巨人之血|火之化身|瓦爾冥約|滅世之語|先祖魂約|側身之擊|青春永駐|荒野領主|空掌之術|創傷信仰|原初飢餓|荒野湧浪咒|緋紅突擊|特拉特斯叛軍之技|秘能箭術|可信之情|堅毅之心|擁抱黑夜|異靈之體|不摧堅志|黯炎盟約|共鳴|心靈昇華|靈能魔符)$/.test(text))return ['天賦']
  if(/^配置/.test(text))return ['天賦']
  if(id.startsWith('sanctum.'))return ['試煉與聖域']
  if(rules.親和.test(text))return ['親和']
  const found=Object.keys(rules).filter(t=>rules[t].test(text))
  if(maps.has(id))found.push('地圖與碑牌')
  return found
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
  const topics=Object.keys(rules)
  assert(topics.length<=64)
  const old=existsSync(out)?json(out):null
  const previous=old?.entries||{}
  const entries={},pending=[],changed=[],notes={},aliases=[],review=[]
  const maps=new Set(data.season.maps.map(r=>r[0]))
  for(const [id,labels] of tw){
    const english=en.get(id)?.has(local[id])?local[id]:en.get(id)?.values().next().value||''
    const text=[...labels].find(t=>/[\u3400-\u9fff]/.test(t))
    const primary=text||labels.values().next().value
    const extra=index.byId.has(id)?'':primary
    for(const alt of en.get(id)||[])if(alt!==english)aliases.push([id,alt])
    if(!text){
      const hint=[...hints].find(([prefix])=>primary.startsWith(prefix))?.[1]
      if(hint)notes[id]={hint}
      else pending.push(id)
    }
    if(!english){
      const suffix=id.slice(id.indexOf('.'))
      const ref='explicit'+suffix
      if(id.startsWith('fractured.stat_2954116742|')&&tw.get(ref)?.has(text)&&en.get(ref)?.size===1)
        notes[id]={reference:en.get(ref).values().next().value}
      else pending.push(id)
    }
    if(/\bDNT\b/.test(primary)||primary.trim()==='使用')notes[id]={...notes[id],review:true}
    const masks=[0,0]
    for(const label of labels)for(const topic of classify(label,id,maps)){
      const i=topics.indexOf(topic)
      assert(i>=0)
      masks[i>>>5]|=1<<(i%32)
    }
    if(!masks.some(Boolean))review.push(primary)
    const item=[masks[0],english,extra,!!text,masks[1]]
    if(JSON.stringify(previous[id])===JSON.stringify(item))entries[id]=previous[id]
    else {changed.push(id);entries[id]=item}
  }
  if(review.length)console.log('待分類',review.length,[...new Set(review)].join('｜'))
  const hashes=[twFile,enFile].map(f=>createHash('sha256').update(readFileSync(f)).digest('hex'))
  const atlas={version:'1.0',date,realm:'tw',hashes,topics,entries,pending,notes,aliases}
  const retired=Object.keys(previous).filter(id=>!tw.has(id))
  console.log({ids:tw.size,local:index.byId.size,changed:changed.length,retired:retired.length,pending})
  if(retired.length)console.log('停用',retired)
  if(changed.length&&changed.length<100)console.log('變更',changed)
  if(JSON.stringify(old)!==JSON.stringify(atlas))writeFileSync(out,JSON.stringify(atlas)+'\n')
}
if(process.argv[1]===fileURLToPath(import.meta.url))build(...process.argv.slice(2,5),process.argv[5]||new URL('../docs/data/affix-tw.json',import.meta.url))
