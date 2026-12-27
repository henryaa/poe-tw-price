import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openMarket,analyze,allRows,plan,formatQueryBody,publicLink} from '../docs/analysis.mjs'
import {affixIndex,findAffixes,extraRow} from '../docs/affixes.mjs'
import {makeWatch,watchJob} from '../docs/watch.mjs'
import {mapSource,matchMap} from '../docs/atlas.mjs'
import {appendSeasonMods} from '../docs/season.mjs'
import {tabletTerms} from '../docs/tablets.mjs'
import {stashExpression} from '../docs/assist.mjs'

const read=p=>readFile(new URL('../docs/'+p,import.meta.url))
const f=JSON.parse(await readFile(new URL('fixtures/precision.json',import.meta.url)))
const market=await openMarket(2,read)
const index=affixIndex(market.db.trade)
const parse=(base,tail)=>analyze(base+'\n--------\n'+tail,market)
const filters=job=>formatQueryBody(job).query.stats.flatMap(g=>g.filters)
const league='瓦爾克拉斯征服者'

test('當季中英文代碼可選取，搜尋保留機制與原有優先順序',async()=>{
  const ids=market.db.trade.season.added.map(([id])=>id)
  assert.equal(new Set(ids).size,600)
  assert.ok(ids.every(id=>index.byId.has(id)))
  assert.equal(findAffixes(index)[0].id,'explicit.stat_3299347043')
  assert.equal(findAffixes(index,'賽季詞條')[0].mark,true)
  assert.equal(findAffixes(index,'賽季 熔爐印記','explicit').length,14)
  assert.equal(findAffixes(index,'血印','fractured').length,4)
  assert.equal(findAffixes(index,'Perfect Forgemark Jewellery','explicit')[0].id,'explicit.forgemarked|9')
  assert.ok(findAffixes(index,'地圖詞綴').length>=200)
  assert.equal(findAffixes(affixIndex((await openMarket(1,read)).db.trade),'賽季').length,0)
})
test('裝備標記、固定數字與浮動值，送出、分享與追價保留原代碼',()=>{
  const s=parse(f.gear,'完美熔爐標記（護甲）\n科馬凱的鮮血標記\n每10未保留的精魂，即增加15(12-16)%法術傷害')
  assert.ok(s.supplement.some(m=>m.id==='explicit.forgemarked|6'&&m.value===null))
  assert.ok(s.supplement.some(m=>m.id==='explicit.stat_2075618365'&&m.value===15))
  const id='explicit.forgemarked|11'
  assert.ok(!filters(plan(s,league)).some(m=>m.id===id))
  const job=plan(s,league,{custom:[extraRow(index.byId.get(id))]})
  assert.deepEqual(filters(job).find(m=>m.id===id),{id,value:{}})
  assert.deepEqual(JSON.parse(new URL(publicLink(job)).searchParams.get('q')).query.stats,formatQueryBody(job).query.stats)
  assert.ok(filters(watchJob(makeWatch(job,{title:'鮮血標記',coin:'divine',limit:5}))).some(m=>m.id===id))
  assert.ok(!parse(f.gear,'每11未保留的精魂，即增加15%法術傷害').supplement?.some(m=>m.id==='explicit.stat_2075618365'))
})
test('破裂、增幅及授予技能同時出現，不能漏掉技能代碼或重複加入',()=>{
  const s=parse(f.gear,'{ 已破裂 前綴 }\n高階熔爐標記 (護甲)\n--------\n命定: 增加等同於你3%最大能量護盾的異常狀態門檻 (rune)\n賦予技能: 等級 12 雷霆衝擊')
  const ids=[...allRows(s).flatMap(r=>r.tradeId||[]),...s.supplement.map(m=>m.id)]
  for(const id of ['fractured.forgemarked|5','rune.stat_2887309','skill.triggered_thunderous_impact'])
    assert.equal(ids.filter(x=>x===id).length,1)
  assert.doesNotThrow(()=>plan(s,league))
})
test('換界石勾選詞綴才加入查詢，保留階級與四維',()=>{
  const s=parse(f.stone,'怪物發射2個額外投射物\n玩家正在持續被時空鎖鏈詛咒\n怪物傷害穿透13%元素抗性')
  assert.equal(s.mods.length,3)
  const id='explicit.stat_1309819744'
  assert.equal(s.mods.find(m=>m.id===id).value,2)
  assert.deepEqual(filters(plan(s,league)),[])
  const job=plan(s,league,{mods:[{id,min:2}]})
  assert.deepEqual(filters(job),[{id,value:{min:2}}])
  assert.equal(job.body.query.filters.map_filters.filters.map_tier.min,15)
  assert.equal(job.body.query.filters.map_filters.filters.map_iir.min,28)
  assert.deepEqual(parse(f.stone,'未鑑定\n怪物發射2個額外投射物').mods,[])
})
test('碑牌固定詞綴與手填次數分離，倉庫書籤可排除危險地圖',()=>{
  const s=parse(f.tablet,'增加20%地圖內的怪物群大小')
  const m=s.supplement.find(m=>m.id==='implicit.stat_3035440454')
  assert.equal(m.value,null)
  const values=filters(plan(s,league,{mods:[{id:m.id}],uses:4}))
  assert.equal(values.find(r=>r.id==='pseudo.pseudo_number_of_uses_remaining').value.min,4)
  const re=stashExpression('額外投射物\n時空鎖鏈','none','',market.mod)
  assert.equal(matchMap(mapSource(f.stone+'\n怪物發射2個額外投射物',2).lines,re).excluded,1)
})
test('國際服英文換界石保留相同詞綴，英文書籤可檢查碑牌',async()=>{
  const intl=await openMarket(2,read,'intl')
  const s=analyze(f.english+'\n--------\nMonsters fire 3 additional Projectiles',intl)
  assert.equal(s.mods[0].id,'explicit.stat_1309819744')
  assert.equal(s.mods[0].value,3)
  assert.equal(mapSource(f.tabletEn,2).type,'Tablets')
  assert.equal(mapSource(f.english+'\nUnidentified',2).unid,true)
  assert.equal(mapSource(f.english,1),null)
})
test('僅已核實的同名神殿代碼合併，譫妄迷霧未能消歧時保留原文',()=>{
  const text='區域中譫妄之霧消散前額外持續4秒'
  const s=parse(f.stone,'地圖內含有額外的一個神殿\n'+text)
  assert.deepEqual(s.mods.map(m=>m.ids),[['explicit.stat_1468737867','explicit.stat_3042527515']])
  assert.deepEqual(s.unmatched,[text])
})
test('台服 T15 掛單的怪物抗性、門檻與負值，不能混入地圖四維',()=>{
  const s=parse(f.stone,'玩家-7%最大抗性\n+31%怪物元素抗性\n增加71%怪物異常狀態門檻\n增加64%怪物的暈眩門檻')
  assert.deepEqual(s.mods.map(m=>[m.id,m.value]),[
    ['explicit.stat_3376488707',-7],['explicit.stat_1054098949',31],
    ['explicit.stat_1994551050',71],['explicit.stat_4101943684',64]])
  assert.equal(s.waystone.values.map_rare_monsters,18)
})

test('碑牌詞綴可依八種底材搜尋，與換界石、其他遊戲分開',async()=>{
  const rows=findAffixes(index,'碑牌詞條')
  assert.ok(rows.length>=100)
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
  for(const id of tabletTerms.keys())assert.ok(rows.includes(index.byId.get(id)),id)
  for(const base of ['裂痕','譫妄','祭祀','總督','探險','輻照','深淵','神廟']){
    const found=findAffixes(index,base+'碑牌')
    assert.equal(found.filter(r=>r.kind==='implicit').length,1)
    assert.ok(found.some(r=>r.id==='explicit.stat_2017682521'))
  }
  assert.equal(findAffixes(index,'碑牌 額外投射物').length,0)
  assert.equal(findAffixes(index,'碑牌詞綴 維里西姆遺物').some(r=>r.id==='explicit.stat_3653794255'),true)
  assert.equal(findAffixes(affixIndex((await openMarket(1,read)).db.trade),'碑牌詞綴').length,0)
})
test('碑牌可指定重骰次數、稀有箱子數量和譫妄暫停秒數',()=>{
  for(const [term,id,min] of [['重骰','120737942',3],['稀有箱子','231864447',2],['暫停','2323782229',4]]){
    const entry=findAffixes(index,'碑牌 '+term).find(r=>r.id==='explicit.stat_'+id)
    const custom=extraRow(entry)
    custom.roll.min=min
    const job=plan(analyze(f.tablet,market),league,{custom:[custom]})
    assert.deepEqual(filters(job).find(r=>r.id===entry.id).value,{min})
  }
})
test('總督碑牌新版文字、兩行固定標記與次數欄分開，英文複數同樣可用',async()=>{
  const text=f.tablet.replace('神廟','總督').replace('在地圖內加入瓦爾烽塔','[ContainsMapBoss|強化]地圖的頭目 (implicit)')
  const s=parse(text,'增加7(5-7)%地圖內的怪物群大小')
  const id='implicit.stat_3376302538'
  assert.equal(s.supplement.find(m=>m.id===id).value,null)
  assert.equal(s.uses,10)
  const ids=[...allRows(s).flatMap(r=>r.tradeId||[]),...s.supplement.map(m=>m.id)]
  assert.equal(ids.filter(x=>x==='explicit.stat_2017682521').length,1)
  const query=filters(plan(s,league,{mods:[{id}],uses:4}))
  assert.deepEqual(query.find(r=>r.id===id).value,{})
  assert.deepEqual(query.filter(r=>r.id==='pseudo.pseudo_number_of_uses_remaining').map(r=>r.value),[{min:4}])
  const intl=await openMarket(2,read,'intl')
  const en=analyze(f.tabletEn.replace('10 Uses','Adds Vaal Beacons to a Map\n10 Uses'),intl)
  assert.ok(en.supplement.some(m=>m.id==='implicit.stat_3035440454'&&m.value===null))
})
test('碑牌後備解析保留減少量方向、多個箱子、重骰與裂痕別名，且不套用於換界石',()=>{
  const sheet={tablet:true,simple:true,mods:[]}
  const text='減少22%地圖內的祭祀神壇重骰所需的貢禮數量\n地圖內的祭祀神壇可以額外重骰3次\n地圖內含有額外的3個稀有箱子\n地圖內的不穩定裂痕會在穩定後生成2名額外稀有怪物'
  appendSeasonMods(sheet,f.tablet+'\n--------\n'+text,market.db.trade,[])
  assert.deepEqual(sheet.mods.filter(m=>m.kind==='explicit').map(m=>[m.id,m.value]),[
    ['explicit.stat_2282052746',-22],['explicit.stat_120737942',3],['explicit.stat_231864447',3],['explicit.stat_3762913035',2]
  ])
  assert.deepEqual(parse(f.stone,text).mods,[])
})

test('兩服自選詞綴依交易代碼區隔，不受切換介面語言影響',async()=>{
  const intl=await openMarket(2,read,'intl')
  const other=affixIndex(intl.db.trade)
  assert.equal(index.byId.size,7152)
  assert.equal(other.byId.size,9552)
  assert.equal(findAffixes(index,'鮮血祝聖').length,0)
  assert.equal(findAffixes(other,'鮮血祝聖').length,17)
  assert.equal(findAffixes(other,'碑牌詞綴').length,124)
  assert.equal(findAffixes(other,'#% increased Tablets found in Area')[0].id,'enchant.stat_3138466258')
  assert.ok(index.byId.has('fractured.stat_2954116742|14777'))
  assert.ok(!other.byId.has('fractured.stat_2954116742|14777'))
  const localized=affixIndex({...market.db.trade,english:intl.db.trade.english})
  assert.equal(localized.byId.size,index.byId.size)
  assert.equal(findAffixes(localized,'鮮血祝聖').length,0)
  assert.equal(findAffixes(index,'升階熔爐標記 飾品','explicit')[0].id,'explicit.forgemarked|19')
  assert.equal(findAffixes(index,'水銀之遺','fractured')[0].id,'fractured.stat_264262054|8')
})
test('選項型天賦改號後，搜尋、貼上和實際查詢一致，特殊來源不重複限定一般版',()=>{
  for(const [name,id] of [['配置普洛斯彼羅的協議',9609],['配置爆破專家',27417],['配置無盡咒語',64037]]){
    const key='enchant.stat_2954116742|'+id
    assert.deepEqual(findAffixes(index,name,'enchant').map(r=>r.id),[key])
    const sheet=parse(f.gear,name+' (enchant)')
    const mods=(sheet.supplement||[]).map(m=>({id:m.id}))
    assert.deepEqual(filters(plan(sheet,league,{mods})).map(r=>r.id),[key])
  }
  for(const [line,id] of [['紅玉之遺 (fractured)','fractured.stat_264262054|9'],['水銀之遺 (fractured)','fractured.stat_264262054|8'],['配置健壯旅人 (crafted)','crafted.stat_2954116742|52803']]){
    assert.deepEqual(filters(plan(parse(f.gear,line),league)).map(r=>r.id),[id])
  }
})
test('國際服鮮血祝聖支援中英文名稱、正確底材、特殊詞綴與剩餘次數',async()=>{
  const intl=await openMarket(2,read,'intl')
  for(const head of ['Item Class: Tablets\nRarity: Unique\nAnoint in Blood\nIrradiated Tablet','物品種類：碑牌\n稀有度：傳奇\n鮮血祝聖\n輻照碑牌']){
    const s=analyze(head+'\n--------\nItem Level: 80\n--------\nAdds Irradiated to a Map\n3 uses remaining (implicit)\n--------\nCannot be applied to Hunting Grounds\nMap contains 2 additional Bloodbound Rogue Exiles\nBlood from slain Enemies in Map merge to summon the Sanguar',intl)
    const q=plan(s,'Standard',{mods:[{id:'explicit.stat_3289741000',min:2}]}).body.query
    assert.equal(q.name,'Anoint in Blood')
    assert.equal(q.type,'Irradiated Tablet')
    assert.match(s.unmatched[0],/summon the Sanguar/)
    assert.equal(s.uses,3)
    assert.equal(s.mods.find(m=>m.id==='explicit.stat_3289741000').value,2)
    assert.equal(s.mods.filter(m=>m.id==='explicit.stat_3674114622').length,1)
  }
})
test('英文碑牌後備解析支援複數、反向數值和同名譫妄詞綴',()=>{
  const s={simple:true,tablet:true,mods:[]}
  appendSeasonMods(s,f.tabletEn+'\n--------\nRitual Altars in Map allow rerolling Favours 3 additional times\nDelirium Fog in Map dissipates 25% slower\nDelirium Fog in Map lasts 12 additional seconds before dissipating\nBreach Hives in Map have 4 additional waves of Hiveborn Monsters',market.db.trade,[])
  assert.deepEqual(s.mods.map(m=>m.value),[3,-25,12,4])
  assert.equal(s.mods[2].ids.length,2)
  assert.equal(s.unmatched,undefined)
})
