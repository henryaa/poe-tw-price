import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {openMarket,analyze,plan,publicLink} from '../docs/analysis.mjs'
import {findAffixes} from '../docs/affixes.mjs'
import {finderIndex,findQuery} from '../docs/finder.mjs'
import {globalLink,inMarket} from '../docs/realm.mjs'
import {makeWatch,restoreWatch,watchJob} from '../docs/watch.mjs'

const read=f=>readFileSync(new URL('../docs/'+f,import.meta.url))
const catalog=JSON.parse(read('data/finder.json'))
function decode(job){
  const u=new URL(publicLink(job))
  assert.equal(u.origin,job.game===1?'https://www.pathofexile.com':'https://pathofexile2.com')
  assert.ok(u.pathname.startsWith('/trade/'+job.op+'/'+(job.game===2?'poe2/':'')+'Standard'))
  return job.game===2?JSON.parse(gunzipSync(Buffer.from(u.pathname.split('/').at(-1),'base64url'))):
    JSON.parse(u.searchParams.get('q'))[job.op==='exchange'?'exchange':'query']
}
for(const game of [1,2]){
  test('PoE '+game+' 國際服雙語與聯盟隔離',async()=>{
    const tw=await openMarket(game,read)
    const intl=await openMarket(game,read,'intl')
    for(const rarity of ['magic','rare']){
      const job=plan(analyze('Sapphire Ring',intl),'Standard',{rarity})
      assert.equal(decode(job).filters.type_filters.filters.rarity.option,rarity)
      const watch=restoreWatch(makeWatch(job,{title:'藍玉戒指',coin:'divine',limit:10}))
      assert.equal(decode(watchJob(watch)).filters.type_filters.filters.rarity.option,rarity)
    }
    const base=game===1?'Leather Belt':'Heavy Belt'
    const clip='Item Class: Belts\nRarity: Unique\nHeadhunter\n'+base+'\n--------\nItem Level: 82'
    const query=s=>plan(analyze(s,intl,{league:'Standard'}),'Standard')
    assert.throws(()=>analyze(clip,tw),/國際服/)
    assert.match(publicLink(plan(analyze('獵首',tw),'標準模式')),/^https:\/\/pathofexile\.tw\//)
    for(const text of [clip,'獵首','Headhunter']){
      const q=decode(query(text))
      assert.equal(q.name,'Headhunter')
      assert.equal(q.type,base)
    }
    for(const text of ['Divine Orb','神聖石'])assert.deepEqual(decode(query(text)).want,['divine'])
    const job=query('獵首')
    for(const league of ['../a','a#x','..','a?b',''])assert.throws(()=>globalLink({...job,league}),/聯盟/)
    if(game===2){
      for(const [word,name] of [['岡姆的壯志',"Kaom's Heart"],["Kaom's Heart","Kaom's Heart"],['Ab Aeterno','Ab Aeterno'],['Deathrattle','Deathrattle'],['Death Articulated','Death Articulated']]){
        const q=decode(query(word))
        assert.equal(q.name,name)
        assert.equal(q.type,undefined)
      }
      assert.throws(()=>query('死亡之聲'),/無法唯一對應/)
    }
    const w=makeWatch(job,{title:'獵首',coin:'divine',limit:8})
    const saved=watchJob(restoreWatch(JSON.parse(JSON.stringify(w))))
    assert.equal(saved.realm,'intl')
    assert.deepEqual(decode(saved).filters.trade_filters.filters.price,{option:'divine',max:8})
    const index=finderIndex(game,catalog,intl.db.trade)
    assert.ok(findAffixes(index.stats,'maximum life').some(s=>s.id==='explicit.stat_3299347043'))
    for(const target of index.targets){
      const q=inMarket(findQuery(index,'Standard',target),intl.global,target.ref).body.query
      if(target.ref)assert.equal(q.name||q.type,target.ref)
      if(q.name&&q.type&&intl.global.bases[q.name])assert.ok(intl.global.bases[q.name].includes(q.type),q.name)
    }
    if(game===1)assert.equal(decode(query('Skyforth')).type,'Sorcerer Boots')
  })
}
