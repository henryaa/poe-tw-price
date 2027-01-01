import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {catalog} from '../docs/core.mjs'
import {formatQueryBody,publicLink} from '../docs/analysis.mjs'
import {extraRow,findAffixes} from '../docs/affixes.mjs'
import {finderIndex,finderStats,findTargets,findQuery,quickStats} from '../docs/finder.mjs'
import {makeWatch,watchJob,restoreWatch,snapshot} from '../docs/watch.mjs'
import {filterListings} from '../docs/equipment.mjs'
const json=async name=>JSON.parse(await readFile(new URL('../docs/data/'+name+'.json',import.meta.url)))
const data=await json('finder'),indices={}
const league='標準模式'
const speed='pseudo.pseudo_increased_movement_speed',ele='pseudo.pseudo_total_elemental_resistance'
const range=(stats,id,min,max)=>{
  const row=extraRow(stats.byId.get(id))
  row.roll={min,max}
  return row
}
for(const game of [1,2]){
  const index=finderIndex(game,data,catalog(await json('poe'+game)).trade)
  indices[game]=index
  const slot=code=>index.slots.get(code).target
  const boots=slot('armour.boots')
  const stats=finderStats(index,boots)
  const query=(t,opts)=>findQuery(index,league,t,opts)
  const prefix='PoE '+game+'　'
  test(prefix+'鑑定狀態可不限，已鑑定與未鑑定均保留其他交易條件',()=>{
    for(const t of [boots,findTargets(index,'藍玉戒指')[0],findTargets(index,'獵首')[0]]){
      for(const identified of ['','true','false']){
        const job=query(t,{identified,corrupted:'false',fracture:'false'})
        const q=JSON.parse(new URL(publicLink(job)).searchParams.get('q')).query
        const misc=q.filters.misc_filters.filters
        assert.deepEqual(misc.identified,identified?{option:identified}:undefined)
        assert.equal(misc.corrupted.option,'false')
        assert.equal(misc.fractured_item.option,'false')
        if(t.name)assert.equal(q.name,t.name)
      }
    }
    assert.throws(()=>query(boots,{identified:'unknown'}),/鑑定狀態/)
  })
  test(prefix+'沒有破裂獨立於汙染，排除與指定破裂詞綴互斥',()=>{
    const filters=opts=>query(boots,opts).body.query.filters.misc_filters?.filters
    assert.equal(filters({})?.fractured_item,undefined)
    assert.equal(filters({unfractured:false,corrupted:'false'}).fractured_item,undefined)
    const only=filters({unfractured:true})
    assert.deepEqual(only.fractured_item,{option:'false'})
    assert.equal(only.corrupted,undefined)
    const entry=stats.rows.find(s=>s.kind==='fractured')
    const row=extraRow(entry)
    assert.throws(()=>query(boots,{unfractured:true,rows:[row]}),/沒有破裂/)
    row.disabled=true
    assert.equal(filters({unfractured:true,rows:[row]}).fractured_item.option,'false')
  })
  test(prefix+'部位、台服中英文名稱和固定底材可分辨',()=>{
    assert.equal(findTargets(index,'靴子')[0],boots)
    assert.equal(findTargets(index,' 護身符 ')[0],slot('accessory.amulet'))
    assert.equal(findTargets(index,'Sapphire ring')[0].base,'藍玉戒指')
    assert.equal(findTargets(index,'藍玉戒指','armour.boots').length,0)
    assert.equal(findTargets(index,'神聖石').some(r=>r.base==='神聖石'),false)
    const head=findTargets(index,'Headhunter')[0]
    assert.equal(head.name,'獵首')
    assert.equal(head.base,game===1?'皮革腰帶':'重革腰帶')
    const unique=query(head).body.query
    assert.equal(unique.filters.type_filters.filters.rarity.option,'unique')
    assert.equal(unique.name,'獵首')
    assert.equal(unique.type,head.base)
    const base=query(findTargets(index,'藍玉戒指')[0],{rarity:'rare'}).body.query
    assert.equal(base.type,'藍玉戒指')
    assert.equal(base.name,undefined)
    assert.deepEqual(base.filters.type_filters.filters,{rarity:{option:'rare'}})
    for(const s of index.slots.values()){
      const stats=finderStats(index,s.target)
      assert.equal(query(s.target).body.query.filters.type_filters.filters.category.option,s.code)
      for(const [,id] of quickStats(s.code,stats))assert.ok(stats.byId.get(id).numeric,id)
    }
  })
  test(prefix+'同類鞋子、裝備數值和合計條件的單價上限可沿用至官網、追價和重開',()=>{
    assert.equal(findAffixes(stats,'ES')[0].id,'property.es')
    const rows=[range(stats,'property.es','170'),range(stats,speed,'30','40'),range(stats,ele,45),range(stats,'property.ilvl',77),range(stats,'property.lvl','',85)]
    const job=query(boots,{rarity:'rare',status:'securable',currency:'divine',budget:'4.5',corrupted:'false',unfractured:true,listed:'1day',rows})
    const q=job.body.query,group=game===1?'armour_filters':'equipment_filters'
    assert.equal(q.name,undefined);assert.equal(q.type,undefined)
    assert.equal(q.filters.type_filters.filters.category.option,'armour.boots')
    assert.equal(q.status.option,'securable')
    assert.deepEqual(q.filters.trade_filters.filters,{indexed:{option:'1day'},price:{option:'divine',max:4.5}})
    assert.deepEqual(q.filters[group].filters,{es:{min:170}})
    assert.equal(q.filters[game===1?'misc_filters':'type_filters'].filters.ilvl.min,77)
    assert.equal(q.filters.misc_filters.filters.corrupted.option,'false')
    assert.equal(q.filters.misc_filters.filters.fractured_item.option,'false')
    assert.equal(q.filters.req_filters.filters.lvl.max,85)
    assert.deepEqual(q.stats[0].filters,[{id:speed,value:{min:30,max:40}},{id:ele,value:{min:45}}])
    assert.deepEqual(JSON.parse(new URL(publicLink(job)).searchParams.get('q')),formatQueryBody(job))
    const watch=makeWatch(job,{coin:'divine',limit:4.5,title:'鞋子',category:'鞋子'})
    const reopened=restoreWatch(JSON.parse(JSON.stringify(watch)))
    assert.deepEqual(watchJob(reopened).body,job.body)
    assert.equal(watchJob(reopened,false).body.query.filters.trade_filters.filters.price.max,undefined)
    assert.equal(q.filters.trade_filters.filters.price.max,4.5)
  })
  test(prefix+'武器數值和非數字選項依遊戲分流，未選條件不送出',()=>{
    const bow=slot('weapon.bow'),idx=finderStats(index,bow)
    const rows=[range(idx,'property.pdps',300),range(idx,'property.aps',1.5),range(idx,'property.crit',6.25)]
    const option=idx.rows.find(r=>r.options?.length>1)
    if(option)rows.push(extraRow(option))
    const out=query(bow,{rows}).body.query
    assert.deepEqual(out.filters[game===1?'weapon_filters':'equipment_filters'].filters,{pdps:{min:300},aps:{min:1.5},crit:{min:6.25}})
    if(option)assert.equal(out.stats[0].filters[0].value.option,option.options[0][0])
    assert.equal(out.filters.trade_filters,undefined)
    rows[0].disabled=true
    assert.ok(!JSON.stringify(query(bow,{rows})).includes('pdps'))
    assert.equal(idx.byId.has('property.es'),false)
  })
  test(prefix+'能盾 142 的裝備不計入 170 門檻，查價與追價都先核對面板再統計',()=>{
    const job=query(boots,{rows:[range(stats,'property.es',170,190)]})
    const offer=(es,price)=>({currency:'divine',amount:price,units:1,seller:1,item:{properties:['鞋子','能量護盾　'+es]}})
    const rows=[offer(142,1),offer(170,2),offer(190,4),offer(191,1),{amount:1,units:1,currency:'divine'}]
    assert.deepEqual(filterListings(job,rows),rows.slice(1,3))
    const w=restoreWatch(JSON.parse(JSON.stringify(makeWatch(job,{coin:'divine',limit:3,title:'測試鞋'}))))
    assert.equal(snapshot(w,rows,1,true).min,2)
    assert.equal(filterListings(watchJob(w),rows).length,2)
    assert.deepEqual(filterListings({...job,finder:false},rows),rows)
    assert.ok(!decodeURIComponent(publicLink(job)).includes('finder'))
    const bow=slot('weapon.bow'),a=finderStats(index,bow)
    const dps=query(bow,{rows:[range(a,'property.pdps',300),range(a,'property.aps',1.4)]})
    const sample=[1.4,1.5].map(speed=>({item:{properties:['物理傷害　100-300','每秒攻擊次數　'+speed]}}))
    assert.deepEqual(filterListings(dps,sample),sample.slice(1))
  })
  test(prefix+'防止錯誤範圍、無單位的預算和無指定的全站搜尋',()=>{
    assert.throws(()=>query(null),/選擇/)
    assert.throws(()=>query(boots,{budget:10}),/通貨/)
    for(const n of [0,-1,Infinity,1e10,'NaN'])assert.throws(()=>query(boots,{budget:n,currency:'divine'}),/最高單價/)
    assert.throws(()=>query(boots,{rows:[range(stats,'property.es',250,100)]}),/上限/)
    assert.throws(()=>query(boots,{rows:[range(stats,'property.es','')]}),/下限/)
    assert.throws(()=>query(boots,{rows:[range(stats,'property.es',-1)]}),/整數/)
    assert.throws(()=>query(boots,{rows:[range(stats,'property.ilvl',100.5)]}),/整數/)
    assert.throws(()=>query(boots,{rows:[range(stats,'property.es',20),range(stats,'property.es',10)]}),/重複/)
    assert.throws(()=>query(boots,{currency:'fake'}),/通貨/)
    assert.throws(()=>query(boots,{rarity:'fake'}),/稀有度/)
    assert.throws(()=>query(boots,{status:'fake'}),/狀態/)
    assert.throws(()=>query(boots,{listed:'fake'}),/上架時間/)
    assert.throws(()=>query(boots,{corrupted:'fake'}),/汙染/)
    assert.throws(()=>findQuery(index,'../',boots),/聯盟/)
  })
}
test('二代同名傳奇可以查全部底材、指定底材，無法挾帶到一代',()=>{
  const index=indices[2],targets=findTargets(index,'岡姆的壯志')
  assert.equal(targets[0].base,'')
  assert.deepEqual(new Set(targets.slice(1).map(t=>t.base)),new Set(['征服者鎧甲','符鍛征服者鎧甲']))
  const [all,exact]=targets.map(t=>findQuery(index,league,t).body.query)
  assert.equal(all.type,undefined);assert.equal(all.name,'岡姆的壯志')
  assert.equal(all.filters.type_filters.filters.category.option,'armour.chest')
  assert.equal(exact.type,targets[1].base)
  assert.throws(()=>findQuery(indices[1],league,targets[0]),/選擇/)
  assert.equal(findTargets(index,'弩')[0].slot.code,'weapon.crossbow')
  assert.equal(indices[1].slots.has('weapon.crossbow'),false)
})
