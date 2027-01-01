import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import data from '../docs/data/codex.json' with {type:'json'}
import patch from '../docs/data/codex-unique.json' with {type:'json'}

const key=x=>x.tw+'\t'+x.base
const old=data.items.filter(x=>x.category==='unique')
const delta=new Map(patch.items.map(x=>[key(x),x]))
const catalog=new Map([...old,...patch.items].map(x=>[key(x),x]))
const get=(tw,base)=>catalog.get(tw+'\t'+base)
const digest=rows=>createHash('sha256').update(JSON.stringify(rows.map(x=>[x.tw,x.base]).sort())).digest('hex')

test('台服物品表完整比對，排除未完成，區分舊版與現行底材',()=>{
 assert.equal(old.length,528)
 assert.equal(delta.size,patch.items.length)
 // 2027-01-01 台服 /api/trade2/data/items 中 flags.unique 的繁中名稱及底材摘要。
 // 兩個舊底材已更正，兩個英文暫名已翻譯，另四件僅上游有記錄。
 const retired=['雷霆步伐\t鑲釘長靴','敬重絲綢\t啟蒙長袍','Caged Mammoth\t泰坦長手套','Gatecrasher\t堅固十字弓','Echo of Kalandra\tPrimordial Blade']
 const all=[...catalog.values()].filter(x=>x.matched&&!retired.includes(key(x)))
 const now=all.filter(x=>!x.source.includes('台服交易站僅列舊版'))
 assert.equal(all.length,841)
 assert.equal(now.length,826)
 assert.equal(digest(all),'57128d6c83f1cecbe4bacef6a31b702f09f96e9b08041db251d5345b25f6351b')
 assert.equal(digest(now),'f07a34840d3e9596e6b7267aa529b0ce30bd60679813c26ceaa96a850337336a')
 assert.equal(new Set(now.map(x=>x.tw)).size,525)
})
test('只補差異，未知來源與掉率不推定，保留原有確定資訊',()=>{
 const groups=new Set([...data.groups.map(x=>x.key),'world','unverified'])
 for(const x of patch.items){
  assert.deepEqual(Object.keys(x).sort(),Object.keys(old[0]).sort())
  assert.equal(x.category,'unique')
  assert.ok(x.tw&&x.en&&x.base&&x.source&&groups.has(x.group))
  const prev=old.find(y=>key(y)===key(x))
  if(prev)assert.notDeepEqual(x,prev)
  if(x.group==='world')assert.ok(old.some(y=>y.en===x.en&&y.group==='world'))
  if(x.group==='unverified'){
   assert.match(x.source,/待查/)
   assert.equal(x.mode,'unknown')
   assert.equal(x.rate,null)
  }
  if(x.rate!=null)assert.equal(x.rate,prev?.rate)
 }
 for(const name of ['札爾特之怒','破門者','塑金者']){
  const x=patch.items.find(x=>x.tw===name&&!x.base.startsWith('符'))
  assert.equal(x.group,'unverified')
  assert.match(x.source,/1\.0\.1/)
 }
 assert.equal(get('鮮血祝聖','輻照碑牌').group,'unverified')
 assert.ok(patch.sources.every(u=>u.startsWith('https://')))
})
test('16 組珠寶，三色巨光譜與同名死亡之聲不能按名稱合併',()=>{
 const jewels=[...catalog.values()].filter(x=>['Emerald','Ruby','Sapphire','Diamond','Time-Lost Diamond','Timeless Jewel'].includes(x.baseEn))
 assert.equal(jewels.length,16)
 for(const b of ['紅寶石','綠寶石','藍寶石'])assert.match(get('巨光譜',b).source,/Gold Spectrum Cache/)
 assert.equal(get('死亡之聲','華麗護手').en,'Death Articulated')
 assert.equal(get('死亡之聲','枝條法器').en,'Deathrattle')
 assert.equal(get('死亡之聲','符煉枝條法器').en,'Deathrattle')
 assert.match(get('力抗黑暗','時迭鑽石').source,/絕望的同盟/)
})
test('符文鍛造依底材和前置物品配對，不帶入普通版掉落率',()=>{
 const made=patch.items.filter(x=>x.source.startsWith('符文鍛造「'))
 assert.equal(made.length,296)
 assert.ok(made.every(x=>x.group==='other_restricted'&&x.rate===null&&x.source.includes('維里西姆')))
 assert.match(get('破門者','符鍛堅固十字弓').source,/維里西姆 360/)
 assert.match(get('囚神杵','符煉加長細杖').source,/符鍛加長細杖/)
 const agnar=get('艾格納','符鍛吸血長劍')
 assert.match(agnar.source,/維里西姆 4000、卓越維里西姆 30、奧爾羅斯的烈陽之徽 1/)
 assert.equal(agnar.baseEn,'')
 assert.equal(get('艾格納','吸血長劍').group,'unverified')
 assert.equal(get('澤佛伊披肩','符煉投機者外衣').group,'unverified')
 assert.match(get('符文之父的視界','古老護衛盾').source,/古老星耀礦石/)
 assert.equal(get('符文之父的視界','古老護衛盾').rate,null)
})

test('三座城堡正確配對軍閥，禁掉狀態與缺資料分開',()=>{
 for(const [name,base,castle,boss] of [['先祖鋼弩','穿刺十字弓','莫魯克亞','勞科托'],
  ['時間之砂','時序權杖','拉薩林','里斯瓦'],['殞落之形','分層鎖甲','拉斯米爾','埃爾德拉']]){
  const x=get(name,base)
  assert.equal(x.group,'conqueror_castles')
  assert.ok(x.source.includes(castle+'城堡')&&x.source.includes(boss))
  assert.equal(x.rate,null)
 }
 const stopped=patch.items.filter(x=>x.source.includes('禁止掉落'))
 assert.equal(stopped.length,10)
 for(const x of stopped){
  assert.equal(x.group,'other_restricted')
  assert.equal(x.rate,null)
  assert.equal(x.mode,'unknown')
 }
 assert.match(get('甲蟲噬咬','縫紉輕鞋').source,/第二章/)
 assert.match(get('甲蟲噬咬','絲絨輕鞋').source,/台服交易站僅列舊版/)
 assert.equal(get('甲蟲噬咬','符煉絲絨輕鞋').group,'unverified')
})

test('絲克瑪聖物、祭祀首領及隱藏兌換不再顯示原始翻譯殘句',()=>{
 assert.match(get('時空之物','絲質之袍').source,/終焉烈焰.*80.*澤洛克/)
 assert.match(get('沙瀑面紗','鎖鍊頭冠').source,/流轉的季節/)
 for(const name of ['艾許特拉之路','扎伊達的長壽','薩弗林的決心'])
  assert.match(get(name,'戒指').source,/領袖的重擔.*三種版本/)
 assert.match(get('從無到有','鑽石').source,/祭祀.*迷霧之王/)
 assert.match(get('誠','詛咒之刃').source,/長卷.*靜謐聖所.*雕像/)
 assert.match(get('智者織衫','華貴環甲').source,/60.*賭神芬多/)
 assert.match(get('元素之章','三相戒指').source,/阿茲莫里山脈.*貝雷克/)
 assert.match(get('幻夢者之掌','神殿權杖').source,/瓦爾寶珠/)
 assert.ok(![...catalog.values()].some(i=>/when completing|after giving|of this item dropped|The big range|secret crafting bench/.test(i.source)))
})
