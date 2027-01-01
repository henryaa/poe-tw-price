import test from 'node:test'
import assert from 'node:assert/strict'
import {matchUniques} from '../docs/unique-match.mjs'
import {expandDrops,currentUnique} from '../docs/codex-valuables.mjs'
import data from '../docs/data/codex.json' with {type:'json'}
import patch from '../docs/data/codex-unique.json' with {type:'json'}

const items=expandDrops(data,patch).items.filter(currentUnique)
const line=(text,x=40,y=10,w=160,h=20)=>({text,x,y,w,h})
const read=(...text)=>matchUniques(items,text.map((s,i)=>line(s,40,10+i*25)))
const named=tw=>items.filter(i=>i.tw===tw)
const based=base=>items.filter(i=>i.base===base)
const spaced=text=>[...text].join('  ')
const mage=named('魔血')[0],hunter=named('獵首')[0]
function check(result,kind,want){
  assert.equal(result.kind,kind,result.reason)
  assert.match(result.reason,/\p{Script=Han}/u)
  assert.equal(result.matches.length,want.length)
  for(const i of want)assert.ok(result.matches.includes(i),i.tw+' '+i.base)
}

test('當季 826 筆繁中名與底材逐筆核對，分行、同行與空白干擾皆回原物件',()=>{
  assert.equal(items.length,826)
  for(const item of items){
    check(read(spaced(item.tw),spaced(item.base),'物品等級：80','增加 20% 移動速度'),'exact',[item])
    check(read(item.tw+'　'+item.base),'exact',[item])
  }
})
test('當季 826 筆英名逐筆核對，英文底材缺漏時保留同名候選，不補造翻譯',()=>{
  for(const item of items){
    if(item.baseEn){
      check(read(spaced(item.en.toUpperCase().replaceAll("'",'’')),item.baseEn),'exact',[item])
      check(read(item.en+' '+item.baseEn),'exact',[item])
    }else check(read(item.en),'candidate',items.filter(i=>i.en===item.en))
    check(read(item.en,item.base),'exact',[item])
  }
})
test('只見名稱或底材一律待核，完整名稱有多種底材時全保留',()=>{
  check(read('魔 血'),'candidate',[mage])
  check(read('Heavy Belt'),'candidate',based('重革腰帶'))
  check(read('未鑑定','實用腰帶'),'candidate',based('實用腰帶'))
  check(read('未鑑定的重革腰帶'),'candidate',based('重革腰帶'))
  check(read('Unidentified Utility Belt'),'candidate',based('實用腰帶'))
  check(read('巨光譜'),'candidate',named('巨光譜'))
  check(read("Kaom’s Heart"),'candidate',named('岡姆的壯志'))
  check(read('死亡之聲'),'candidate',named('死亡之聲'))
  check(read('Deathrattle'),'candidate',named('死亡之聲').filter(i=>i.en==='Deathrattle'))
  check(read('巨光譜','紅寶石'),'exact',named('巨光譜').filter(i=>i.base==='紅寶石'))
})
test('逐組核對中英文同名與共用底材，未取得完整配對不可挑選其中一個版本',()=>{
  for(const key of ['tw','en','base','baseEn']){
    for(const [text,variants] of Object.entries(Object.groupBy(items,i=>i[key]))){
      if(text)check(read('稀有度：傳奇',text),'candidate',variants)
    }
  }
})
test('近似名稱、近似底材與未鑑定標記都不作唯一判定',()=>{
  check(read('魔皿','實用腰帶'),'candidate',[mage])
  check(read('Headhunler','Heavy Belt'),'candidate',[hunter])
  check(read('M a g e b l o o d Utility BeIt'),'candidate',[mage])
  check(read('岡姆的壯忘'),'candidate',named('岡姆的壯志'))
  check(read('巨光譜','紅寶右'),'candidate',named('巨光譜').filter(i=>i.base==='紅寶石'))
  check(read('魔血','實用腰帶','未 鑑 定'),'candidate',[mage])
  check(read('Rarity: Rare','Mageblood','Utility Belt'),'candidate',[mage])
  assert.notEqual(read('魔血','重革腰帶').kind,'exact')
})
test('多件並排、同名多底材與錯位不交叉誤配',()=>{
  const both=[line('魔血'),line('獵首',450),line('Heavy Belt',450,35),line('實用腰帶',40,35)]
  check(matchUniques(items,both),'candidate',[mage,hunter])
  check(read('魔血 實用腰帶','獵首 重革腰帶'),'candidate',[mage,hunter])
  check(read('魔血 實用腰帶','獵手 重革腰帶'),'candidate',[mage,hunter])
  check(read('魔血 實用腰帶','魔血 實用腰帶'),'candidate',[mage])
  check(read('巨光譜','紅寶石','巨光譜','綠寶石'),'candidate',named('巨光譜').filter(i=>i.base!=='藍寶石'))
  for(const base of [line('實用腰帶',600,35),line('實用腰帶',40,300)]){
    assert.notEqual(matchUniques(items,[line('魔血'),base]).kind,'exact')
  }
})
test('橫向碎字和順序顛倒的 OCR 框依實際位置核對，輸入不變',()=>{
  const hits=[line('實 用 腰 帶',40,35,80),line('血',83,10,19),line('魔',60,10,20)]
  const before=structuredClone(hits)
  check(matchUniques(items,hits),'exact',[mage])
  assert.deepEqual(hits,before)
  check(matchUniques(items,[line('Headhunter',40,25,100),line('Heavy Belt',148,25,90)]),'exact',[hunter])
  check(read('傳奇：魔血','實用腰帶'),'exact',[mage])
})
test('無內容、介面常用字、說明及詞綴文字不回報傳奇',()=>{
  for(const text of ['','稀有度：傳奇','物品種類：戒指','未鑑定','仁','鐵握','穿心','刺殺','魔力','生命','品質：+20%',
    '增加 50% 獵首掉落率','魔血的效果','需求等級 80','+40 最大生命','裝備時獲得魔血','擊中時有機率施加流血',
    'Requires Level 80','Increased Armour','+30% to Cold Resistance','You have Headhunter']){
    check(read(text),'none',[])
  }
  check(read('稀有度：稀有','無名腰帶','重革腰帶'),'none',[])
  check(matchUniques(items,[null,{},line(null)]),'none',[])
  check(matchUniques([], [line('魔血 實用腰帶')]),'none',[])
})
test('圖鑑切換或修改後不引用前次傳奇',()=>{
  const local=[{...mage}]
  check(matchUniques(local,[line('魔血 實用腰帶')]),'exact',local)
  local[0].tw='測試腰帶'
  check(matchUniques(local,[line('測試腰帶 實用腰帶')]),'exact',local)
  local[0]=hunter
  check(matchUniques(local,[line('魔血 實用腰帶')]),'none',[])
})
