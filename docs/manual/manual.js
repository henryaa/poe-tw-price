'use strict'
const sheets=Array.from(document.querySelectorAll('.sheet'))
const links=Array.from(document.querySelectorAll('.side a'))
const jump=document.getElementById('jump')
let setting=false,selected
function highlight(){
  setting=false
  const limit=Math.max(86,window.innerHeight*.25)
  const atEnd=window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-2
  const active=atEnd?sheets.length-1:Math.max(0,sheets.findLastIndex(el=>el.getBoundingClientRect().top<=limit))
  if(selected===active)return
  selected=active
  links.forEach((link,i)=>{
    if(active===i)link.setAttribute('aria-current','location')
    else link.removeAttribute('aria-current')
  })
  jump.selectedIndex=active
  const box=links[active],menu=box.parentElement
  if(menu.clientHeight){
    const y=box.getBoundingClientRect().top-menu.getBoundingClientRect().top
    if(y<0||y+box.clientHeight>menu.clientHeight)menu.scrollTop+=y-menu.clientHeight/2
  }
}
function schedule(){
  if(!setting){setting=true;requestAnimationFrame(highlight)}
}
window.addEventListener('scroll',schedule,{passive:true})
window.addEventListener('resize',schedule)
window.addEventListener('pageshow',schedule)
jump.addEventListener('change',()=>{location.hash=jump.value})
highlight()

const dlg=document.getElementById('viewer'),img=document.getElementById('photo')
const view=document.getElementById('viewBox'),scale=document.getElementById('magnify')
const setScale=actual=>{
  view.classList.toggle('actual',actual)
  scale.textContent=actual?'符合視窗':'原尺寸'
  view.scrollTop=0;view.scrollLeft=0
}
for(const button of document.querySelectorAll('.zoom')){
  button.addEventListener('click',()=>{
    const original=button.querySelector('img')
    img.src=original.src;img.alt=original.alt
    document.getElementById('imageDesc').textContent=button.nextElementSibling?.textContent||original.alt
    dlg.showModal();setScale(false)
  })
}
scale.onclick=()=>setScale(!view.classList.contains('actual'))
img.onclick=()=>scale.click()
document.getElementById('dismiss').onclick=()=>dlg.close()
dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()})
