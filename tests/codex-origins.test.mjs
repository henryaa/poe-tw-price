import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../docs/data/codex.json' with {type:'json'}
import patch from '../docs/data/codex-unique.json' with {type:'json'}
import gems from '../docs/data/codex-gems.json' with {type:'json'}
import {expandDrops} from '../docs/codex-valuables.mjs'
import {searchDrops} from '../docs/codex.mjs'
import {withDrops} from '../docs/codex-drops.mjs'
import {refineOrigins} from '../docs/codex-origins.mjs'

const raw=expandDrops(data,patch),input={...raw,items:[...raw.items,...gems.items]}
const before=structuredClone(input)
const out=refineOrigins(input)
const pick=(tw,base)=>out.items.find(i=>i.tw===tw&&(!base||i.base===base))
const ours=i=>i.group==='other_restricted'&&i.source!=='其他機制 / 專屬地圖限定掉落'

test('567 筆有明確來源的限定物品各自歸類，保留順序、價格鍵、機率與其他來源',()=>{
 assert.equal(input.items.filter(ours).length,567)
 assert.deepEqual(input,before)
 assert.equal(out.items.length,input.items.length)
 const groups=new Map(out.groups.map(g=>[g.key,g]))
 assert.equal(groups.size,out.groups.length)
 for(const [n,i] of input.items.entries()){
  const r=out.items[n]
  if(!ours(i)){assert.deepEqual(r,i);continue}
  assert.notEqual(r.group,'other_restricted',i.tw)
  const g=groups.get(r.group)
  assert.ok(g?.tw&&g.en&&g.entry&&r.source,i.tw)
  assert.deepEqual({...r,group:i.group,source:i.source},i)
  assert.doesNotMatch(r.source,/^(?:Was |any |Can also|Obtained|monsters |Drops in|Azmeri |Has a chance|map bosses)/)
 }
 assert.deepEqual(refineOrigins(out),out)
})
test('同名底材不混用，保留原符鍛與符煉配方、數量及停用狀態',()=>{
 assert.equal(searchDrops(out,{group:'runeforged'}).length,59)
 assert.equal(searchDrops(out,{group:'runemastered'}).length,237)
 assert.match(pick('不敗亡者','符煉宏偉華服').source,/維里西姆 580、卓越維里西姆 2/)
 assert.equal(pick('甲蟲噬咬','縫紉輕鞋').group,'campaign_act2')
 assert.equal(pick('甲蟲噬咬','絲絨輕鞋').group,'legacy_base')
 assert.equal(pick('甲蟲噬咬','符煉縫紉輕鞋').group,'runemastered')
 assert.match(pick('傳承．皇家衛甲').source,/停用/)
 assert.match(pick('傳承．賓登之角').source,/「賓登之角」.*摧毀/)
 assert.match(pick('完美嫻熟符文').source,/匠鍛符文.*高階嫻熟符文/)
})
test('中英地圖名、族裔、汙染與附身條件可檢索',()=>{
 for(const query of ['封印的寶庫','Sealed Vault','馬茲里']){
  assert.ok(searchDrops(out,{query,category:'support'}).some(i=>i.tw==='阿茲里的魅惑'))
 }
 assert.equal(searchDrops(out,{group:'azmeri_spirit',query:'春兔'}).length,1)
 assert.match(pick('浮誇精髓').source,/釋放怪物前.*瓦爾寶珠/)
 assert.match(pick('晦澀之鑰').source,/神秘饋贈/)
 assert.match(pick('輻照碑牌').source,/億萬年的汙染.*70/)
 assert.match(pick('狡兔魔偶').source,/Spring Hare/)
})
test('純傳奇入口與已由其他模組校正的資料不重複分組',()=>{
 const clean=refineOrigins({...raw,items:raw.items.filter(i=>i.category==='unique')})
 assert.ok(!clean.groups.some(g=>['other_restricted','jade_isles'].includes(g.key)))
 const sample={...pick('甲蟲噬咬','縫紉輕鞋'),group:'custom',source:'獨立校正',rate:20,mode:'pool'}
 const result=refineOrigins({items:[sample],groups:[{key:'custom'}]})
 assert.deepEqual(result.items,[sample])
 assert.deepEqual(result.groups,[{key:'custom'}])
})

test('圖鑑整合分類全部 591 筆，舊配方不作現行取得提示，待查項目獨立列出',()=>{
 const expanded=withDrops(raw,gems)
 const items=input.items.flatMap((i,n)=>i.group==='other_restricted'?[expanded.items[n]]:[])
 assert.equal(items.length,591)
 assert.equal(new Set(items.map(i=>i.group)).size,45)
 assert.ok(!expanded.groups.some(g=>g.key==='other_restricted'))
 assert.ok(items.every(i=>i.source&&expanded.groups.some(g=>g.key===i.group)))
 assert.equal(items.find(i=>i.en==='Perfect Vision Rune').group,'special_vision')
 assert.equal(items.find(i=>i.en==='Convention Treasure').group,'special_convention')
 assert.equal(items.find(i=>i.en==='Fortified Orb of Sacrifice').group,'special_sacrifice')
 assert.deepEqual(items.filter(i=>i.group==='special_pending').map(i=>i.en).sort(),
  ['Coalesced Essence','Warding Rune of Bravado'])
})
