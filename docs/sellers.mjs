import {$,native,node,send} from './ui.mjs'

// Only opaque references follow a listing through summarization, preview and watch views.
// Neither a result cache serialized to JSON nor a watch-history export carries a seller name.
let revision=0,labels=new WeakMap(),show=false,match=false
export function sellerControls(results){
  if(!native)return
  const field=$('selfSeller'),flag=$('showSeller')
  flag.checked=false;field.value=''
  const apply=()=>{
    const mine=field.value.trim()
    if(/[\p{C}<>]/u.test(mine)||mine.length>80){
      $('sellerStatus').textContent='帳號格式不符，請輸入交易站顯示的完整帳號。';return
    }
    show=flag.checked;match=!!mine
    labels=new WeakMap()
    for(const n of document.querySelectorAll('.localSeller'))n.remove()
    results.cache.clear()
    send({action:'sellerOptions',show,mine,revision:++revision})
    $('sellerStatus').textContent=show?'新查價將顯示賣家帳號。'+(match?'同時標記自己的掛單。':''):
      match?'新查價只標記自己的掛單。':'已清除並隱藏。'
  }
  $('applySeller').onclick=apply
  $('clearSeller').onclick=()=>{flag.checked=false;field.value='';apply()}
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();apply()}}
  $('restore').addEventListener('click',()=>$('clearSeller').click())
}
export function attachSellers(msg){
  const {badges,sellerRevision}=msg
  delete msg.badges;delete msg.sellerRevision
  if(!native||sellerRevision!==revision||!Array.isArray(badges)||!Array.isArray(msg.rows)||(!show&&!match))return
  for(const row of msg.rows){
    if(!Number.isInteger(row.seller)||row.seller<0)continue
    const b=badges[row.seller]
    if(!b)continue
    const name=show&&typeof b.name==='string'?b.name.slice(0,80):''
    const own=match&&b.own===true
    if(!name&&!own)continue
    row.tag={}
    labels.set(row.tag,{name,own})
  }
}
export function sellerBadge(row){
  const b=labels.get(row.tag)
  if(!b)return null
  const title=[b.own?'我的掛單':'',b.name].filter(Boolean).join(' · ')
  const label=node('small',title,'localSeller'+(b.own?' myOffer':''))
  label.title=title
  return label
}
