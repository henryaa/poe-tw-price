import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {openMarket,analyze,plan,formatQueryBody,publicLink} from '../docs/analysis.mjs'
import {request} from '../docs/core.mjs'
import {inMarket} from '../docs/realm.mjs'
import {finderIndex,findQuery,findTargets} from '../docs/finder.mjs'
import {makeWatch,restoreWatch,watchJob} from '../docs/watch.mjs'
import {equipmentQuery} from '../docs/equipment-query.mjs'

const read=f=>readFileSync(new URL('../docs/'+f,import.meta.url))
const catalog=JSON.parse(read('data/finder.json'))
const league='標準模式'
const base=(type='藍玉戒指',opts={})=>request({base:type},2,league,opts)
const property=(key,min)=>({tradeId:['property.'+key],roll:{min}})
const json=v=>JSON.parse(JSON.stringify(v))
const rule=(id,value={min:3})=>({id,value})
const ring='物品種類: 戒指\n稀有度: 稀有\n黑色 惡魔\n藍玉戒指\n--------\n物品等級: 80\n--------\n+40 最大生命\n+20% 火焰抗性'

for(const game of [1,2]){
  test('PoE '+game+' 實際解析與 Finder 合併，保留原狀態、計價、引擎詞綴和未改的篩選',async()=>{
    const market=await openMarket(game,read)
    const index=finderIndex(game,catalog,market.db.trade)
    const original=plan(analyze(ring,market),league,{currency:'divine_chaos',ilvl:78,quality:15,listed:'3days'})
    const search=findQuery(index,league,findTargets(index,'藍玉戒指')[0],{
      status:'any',rarity:'magic',rows:[property('ilvl',82),property('lvl',12)],corrupted:'true'})
    const before=structuredClone([original,search])
    const job=equipmentQuery(original,search)
    const q=job.body.query,f=q.filters
    assert.equal(q.type,'藍玉戒指')
    assert.equal(f.type_filters.filters.category,undefined)
    assert.equal(f.type_filters.filters.rarity.option,'magic')
    assert.equal(f.misc_filters.filters.corrupted.option,'true')
    assert.deepEqual(f.trade_filters,original.body.query.filters.trade_filters)
    assert.equal(f.req_filters.filters.lvl.min,12)
    const general=f[game===2?'type_filters':'misc_filters'].filters
    assert.equal(general.ilvl.min,82)
    assert.equal(general.quality.min,15)
    assert.deepEqual(q.status,original.body.query.status)
    assert.deepEqual(job.coins,['divine','chaos'])
    assert.equal(Object.hasOwn(job,'finder'),false)
    assert.ok(q.stats[0].filters.some(s=>s.disabled))
    assert.deepEqual(q.stats,original.body.query.stats)
    const url=new URL(job.url)
    assert.equal(url.hostname,'pathofexile.tw')
    assert.equal(decodeURIComponent(url.pathname),(game===2?'/trade2/search/poe2/':'/trade/search/')+league)
    assert.deepEqual(JSON.parse(url.searchParams.get('q')),json(job.body))
    assert.deepEqual(JSON.parse(new URL(publicLink(job)).searchParams.get('q')),formatQueryBody(job))
    q.stats[0].filters.length=0
    general.ilvl.min=1
    job.coins.pop()
    assert.deepEqual([original,search],before)
  })

  test('PoE '+game+' 面板與插槽整欄覆蓋，預算取代雙幣，監看可還原',async()=>{
    const market=await openMarket(game,read)
    const index=finderIndex(game,catalog,market.db.trade)
    const original=plan(analyze('獵首',market),league,{currency:'divine_exalted',status:'online'})
    original.finder=true
    const panel=game===2?'equipment_filters':'armour_filters'
    original.body.query.filters[panel]={filters:{es:{min:50,max:150},ev:{min:70}}}
    const socket=game===2?'rune_sockets':'links'
    const search=findQuery(index,league,index.slots.get('armour.boots').target,{
      currency:'chaos',budget:4.5,rows:[property('es',170),property(socket,2)]})
    const job=equipmentQuery(original,search)
    const q=job.body.query
    assert.equal(q.name,undefined)
    assert.equal(q.type,undefined)
    assert.equal(q.filters.type_filters.filters.category.option,'armour.boots')
    assert.deepEqual(q.filters[panel].filters.es,{min:170})
    assert.deepEqual(q.filters[panel].filters.ev,{min:70})
    assert.equal(q.filters[game===2?panel:'socket_filters'].filters[socket].min,2)
    assert.deepEqual(q.filters.trade_filters.filters.price,{option:'chaos',max:4.5})
    assert.equal(job.coins,undefined)
    assert.equal(q.status.option,'online')
    assert.equal(job.finder,true)
    const w=makeWatch(job,{title:'測試鞋',limit:4.5,coin:'chaos'})
    const restored=watchJob(restoreWatch(json(w)))
    assert.deepEqual(restored.body,formatQueryBody(job))
    assert.equal(restored.finder,true)
  })

  test('PoE '+game+' 國際服多底材分別重建網址，保留各自的條件',async()=>{
    const market=await openMarket(game,read,'intl')
    const index=finderIndex(game,catalog,market.db.trade)
    const original=plan(analyze('Headhunter',market),'Standard',{currency:'divine',listed:'1day'})
    const parts=['Sapphire Ring','Ruby Ring'].map(word=>{
      const t=findTargets(index,word)[0]
      return inMarket(findQuery(index,'Standard',t,{rarity:'rare',identified:'false'}),market.global,t.ref)
    })
    const job=equipmentQuery(original,{...parts[0],parts})
    assert.deepEqual(job.body,job.parts[0].body)
    assert.equal(job.url,job.parts[0].url)
    assert.deepEqual(job.parts.map(p=>p.body.query.type),['Sapphire Ring','Ruby Ring'])
    for(const part of job.parts){
      const u=new URL(part.url)
      assert.equal(u.hostname,game===2?'pathofexile2.com':'www.pathofexile.com')
      const q=game===2?JSON.parse(gunzipSync(Buffer.from(u.pathname.split('/').at(-1),'base64url'))):
        JSON.parse(u.searchParams.get('q')).query
      assert.deepEqual(q,json(part.body.query))
      assert.equal(q.name,undefined)
      assert.equal(q.filters.trade_filters.filters.price.option,'divine')
      assert.equal(q.filters.trade_filters.filters.indexed.option,'1day')
      assert.equal(q.filters.type_filters.filters.rarity.option,'rare')
      assert.equal(q.filters.misc_filters.filters.identified.option,'false')
      assert.ok(!part.parts)
    }
    job.parts[0].body.query.filters.trade_filters.filters.price.option='chaos'
    assert.equal(job.parts[1].body.query.filters.trade_filters.filters.price.option,'divine')
  })
}

test('保留同目標識別碼、特殊查詢和 precision，更換底材時移除舊識別碼',()=>{
  const original=base()
  original.finder=false
  original.stoneMode=2
  original.body.engine='new'
  const q=original.body.query
  q.name={option:'特例',discriminator:'unique-id'}
  q.type={option:'藍玉戒指',discriminator:'base-id'}
  q.filters.map_filters={filters:{map_tier:{min:15,max:15}}}
  const same=base()
  same.body.query.name='特例'
  const result=equipmentQuery(original,same)
  assert.deepEqual(result.body,original.body)
  assert.equal(result.finder,false)
  assert.equal(result.stoneMode,2)
  const other=equipmentQuery(original,base('紅玉戒指'))
  assert.equal(other.body.query.name,undefined)
  assert.equal(other.body.query.type,'紅玉戒指')
  assert.deepEqual(other.body.query.filters,q.filters)
})

test('二代同名傳奇從指定底材改查全部，再以兩個底材分開查價與追價',async()=>{
  const market=await openMarket(2,read)
  const index=finderIndex(2,catalog,market.db.trade)
  const [all,...parts]=findTargets(index,'岡姆的壯志').map(t=>findQuery(index,league,t,{currency:'divine',budget:10}))
  const original=plan(analyze('獵首',market),league,{currency:'exalted_chaos'})
  const any=equipmentQuery(original,all)
  assert.equal(any.body.query.name,'岡姆的壯志')
  assert.equal(any.body.query.type,undefined)
  assert.equal(any.body.query.filters.type_filters.filters.category.option,'armour.chest')
  const group=equipmentQuery(any,{...parts[0],parts})
  assert.deepEqual(group.parts.map(p=>p.body.query.type),['征服者鎧甲','符鍛征服者鎧甲'])
  for(const part of group.parts){
    assert.equal(part.body.query.filters.type_filters.filters.category,undefined)
    assert.equal(part.body.query.filters.type_filters.filters.rarity.option,'unique')
    const watched=watchJob(makeWatch(part,{title:'同名傳奇',coin:'divine',limit:10}))
    assert.deepEqual(watched.body,formatQueryBody(part))
    assert.deepEqual(JSON.parse(new URL(part.url).searchParams.get('q')),json(part.body))
  }
})

test('引擎 count、排除、傭兵組原樣保留，手填多 ID 及選項仍為獨立條件',()=>{
  const original=base(),search=base()
  const a=original.body.query.stats,b=search.body.query.stats
  a[0].filters.push({...rule('a'),disabled:true})
  a.push({type:'count',value:{min:1,max:1},filters:[rule('b'),rule('c')]},
    {type:'not',filters:[rule('d')]},{type:'mercenary',filters:[rule('b')]},
    {type:'and',disabled:true,filters:[rule('e')]})
  b[0].filters.push(rule('a',{option:0}),rule('e',{option:'cold'}))
  b.push({type:'count',value:{min:1},filters:[rule('f'),rule('g')]})
  const out=equipmentQuery(original,search).body.query.stats
  assert.deepEqual(out[0].filters,[...a[0].filters,...b[0].filters])
  assert.deepEqual(out.slice(1),[...a.slice(1),b[1]])
  for(const id of ['b','c','d','a','g']){
    b[1].filters.push(rule(id))
    assert.throws(()=>equipmentQuery(original,search),/重複/)
    b[1].filters.pop()
  }
})

test('僅明確計價取代原價，保留未指定稀有度與其他交易欄位',()=>{
  const original=base('藍玉戒指',{currency:'divine'})
  original.body.query.filters.type_filters={filters:{rarity:{option:'magic'}}}
  const fixed=base('紅玉戒指',{currency:'chaos'})
  const out=equipmentQuery(original,fixed).body.query.filters
  assert.equal(out.trade_filters.filters.price.option,'chaos')
  assert.equal(out.type_filters.filters.rarity.option,'magic')
  fixed.body.query.filters.trade_filters.filters.price={option:'priced'}
  assert.equal(equipmentQuery(original,fixed).body.query.filters.trade_filters.filters.price.option,'divine')
})

test('跨版本、跨市場、跨聯盟、多底材內混入異服、空目標和破裂互斥均擋下',()=>{
  const original=base(),search=base()
  for(const patch of [{league:'其他'},{realm:'intl'},{game:1},{op:'exchange'}]){
    assert.throws(()=>equipmentQuery(original,{...search,...patch}))
    assert.throws(()=>equipmentQuery(original,{...search,parts:[search,{...search,...patch}]}))
  }
  assert.throws(()=>equipmentQuery(original,{...search,parts:[]}),/底材/)
  assert.throws(()=>equipmentQuery(original,request({},2,league)),/部位/)
  original.body.query.stats[0].filters.push(rule('fractured.stat_1'))
  search.body.query.filters.misc_filters={filters:{fractured_item:{option:'false'}}}
  assert.throws(()=>equipmentQuery(original,search),/破裂/)
})
