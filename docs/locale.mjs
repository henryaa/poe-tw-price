import en from './en.mjs'
import {international} from './realm.mjs'

// Only translate the display. Keep form values, saved data and search bodies unchanged.
const key='xingheng.language'
export let english=false
try{english=localStorage.getItem(key)==='en'}catch{}
const han=/[\u3400-\u9fff]/
const attr=['title','aria-label','placeholder','alt']
const originals=new WeakMap()
let terms=new Map()
const phrases=Object.keys(en).filter(s=>han.test(s)&&s.length>1&&!s.includes('\n')).sort((a,b)=>b.length-a.length)
const regex=new RegExp(phrases.map(s=>s.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&')).join('|'),'gu')
const term=s=>Object.hasOwn(en,s)?en[s]:terms.get(s)
function convert(s){
  if(!han.test(s))return s
  const label=s.trim(),exact=term(label)
  if(label.startsWith('已準備搜尋「'))return 'Ready to search for '+(term(label.slice(6,-1))||label.slice(6,-1))
  if(/^\d+點(力量|敏捷|智慧)$/.test(label))return '+'+label.split('點')[0]+' '+term(label.split('點')[1])
  if(exact)return s.replace(label,()=>exact)
  if(label.startsWith('切換到')&&label.includes('未儲存'))return 'Switch to '+(international?'TW':'Global')+'? Unsaved filters will be cleared.'+(label.includes('監看窗')?' Active watch windows will close.':'')+' Saved alerts stay separate by region.'
  if(label.startsWith('已選 ')||label.startsWith('已存 ')){
    const n=label.match(/\d+(?:\s*\/\s*\d+)?/)?.[0]
    if(n)return label.startsWith('已存 ')?'Saved alerts · '+n:n+' selected'
  }
  if(s.length>500||s.includes('\n--------'))return s
  const translated=label.replace(/[\u3400-\u9fff]+/g,k=>terms.get(k)||k).replace(regex,k=>' '+en[k]+' ').replace(/[\u3400-\u9fff]+/g,k=>term(k)?' '+term(k)+' ':k)
  if(han.test(translated))return s
  return translated.replaceAll('（','(').replaceAll('）',')').replaceAll('「','“').replaceAll('」','”')
    .replace(/[ \t　]+/g,' ').replace(/ +([,.)%])/g,'$1').replace(/\( +/g,'(').trim()
}
function apply(n,k,src,write,override){
  let saved=originals.get(n)
  const prior=saved?.get(k)
  const original=prior&&src===prior.rendered?prior.original:src
  if(!english){
    if(src!==original)write(original)
    saved?.delete(k)
    return
  }
  if(!original||!han.test(original)&&!override)return
  const rendered=override||convert(original)
  if(rendered!==src)write(rendered)
  if(!saved)originals.set(n,saved=new Map())
  saved.set(k,{original,rendered})
}
function paint(n){
  if(n.nodeType===3){
    const p=n.parentElement
    if(p?.id==='logText'){apply(n,'text',n.data,v=>{n.data=v},n.data.split('\n').map(convert).join('\n'));return}
    if(!p||p.matches('script,style,textarea,pre,code')||p.closest('[translate=no]'))return
    apply(n,'text',n.data,v=>{n.data=v},p.dataset?.english?convert(p.dataset.english):undefined)
  }else if(n.nodeType===1){
    for(const k of attr)if(n.hasAttribute(k))apply(n,k,n.getAttribute(k),v=>n.setAttribute(k,v))
  }
}
function walk(n){
  paint(n)
  if(n.nodeType!==1)return
  const walker=document.createTreeWalker(n,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
  while(walker.nextNode())paint(walker.currentNode)
}
const observer=new MutationObserver(records=>{
  const roots=new Set()
  for(const r of records){
    if(r.type==='childList')for(const n of r.addedNodes)roots.add(n)
    else roots.add(r.target)
  }
  observer.disconnect()
  for(const n of roots)if(n.isConnected)walk(n)
  observe()
})
function observe(){
  if(english)observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attr})
}
function repaint(){
  observer.disconnect()
  document.documentElement.lang=english?'en':'zh-Hant-TW'
  walk(document.documentElement)
  for(const b of document.querySelectorAll('[data-language]')){
    b.textContent=english?'繁中':b.dataset.language
    b.lang=english?'zh-Hant-TW':'en'
    b.title=b.ariaLabel=english?'切換為繁體中文':'Switch to English'
  }
  observe()
}
let active
const cache=new Map()
export async function marketLabels(m){
  active=m
  terms=new Map()
  if(!english||!m)return
  let data=m.global
  if(!data){
    if(!cache.has(m.game))cache.set(m.game,fetch(new URL('./data/poe'+m.game+'-en.json',import.meta.url)).then(r=>r.json()))
    try{data=await cache.get(m.game)}catch{cache.delete(m.game);return}
    if(m!==active||!english)return
    m.db.trade.english=data.stats
  }
  for(const [label,ids] of Object.entries(m.db.trade.labels)){
    const ref=data.stats[ids[0]]
    if(ref)terms.set(label,ref)
  }
  for(const [key,values] of Object.entries(data.names))if(values.length===1)terms.set(key,values[0])
  repaint()
}
export function languagePicker(changed){
  repaint()
  for(const b of document.querySelectorAll('[data-language]'))b.onclick=()=>{
    english=!english
    try{localStorage.setItem(key,english?'en':'zh-Hant-TW')}catch{}
    repaint()
    changed?.(english)
    marketLabels(active)
    const frame=document.querySelector('#starpath iframe[src]')
    if(frame)frame.src=frame.src
  }
}
