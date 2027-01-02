import {languagePicker} from './locale.mjs'
import {plots} from './starpath-data.mjs'

if(window.self!==window.top){
  document.body.classList.add('embedded')
  try{
    const host=window.parent.document.body
    const update=()=>{document.body.dataset.theme=host.dataset.theme}
    new MutationObserver(update).observe(host,{attributes:true,attributeFilter:['data-theme']})
    update()
  }catch{} // 其他來源嵌入時使用獨立配色。
  // 內嵌頁僅供查閱，資料連結保留在獨立網頁。
  for(const a of document.querySelectorAll('footer a'))a.replaceWith(a.textContent)
}
const q=id=>document.getElementById(id),pad=n=>('0'+n).slice(-2),steps=plots.map(()=>1)
let selected=0

function go(n){
 const p=plots[selected];n=Math.max(1,Math.min(p.nd.length-1,n));steps[selected]=n;q('step').value=n;q('value').textContent=n+' / '+(p.nd.length-1);
 const v=p.nd[n],r=p.rows.find(k=>k.start<=n&&n<=k.end),prev=v.prev?'第 '+pad(v.prev)+' 點':'起點';
 q('here').innerHTML='<b>'+pad(n)+'　'+v.label+'</b>　接'+prev+'<br>'+(v.kind==='small'&&n<r.end?'過路小點，沿線接「'+r.label+'」。':r.hint)+(v.lock?'<br><em>這條支線須先完成　'+v.lock+'</em>':'');
 const main=selected===0;
 if(main){
   const j=Math.floor((n-1)/25);
   Array.from(q('jumps').children).forEach((b,i)=>b.setAttribute('aria-pressed',i===j));
   q('tip').textContent=n<=12?p.note:n<=25?'13 需東側謎團密室，15 需燃燒豐碑。21、22 尚未解鎖可先補 23–25。':n<=50?'26 和 31 都從起點另開支線。44 需聖祖殿，未解鎖可先從 41 接 45。':'51 需西側謎團密室。建議最後再點提高沙漠難度的 75。';
 }
 let s='';
 for(let [a,b] of p.edge){const u=p.nd[a],w=p.nd[b];s+='<line x1="'+u.x+'" y1="'+u.y+'" x2="'+w.x+'" y2="'+w.y+'" stroke="'+(Math.max(a,b)<=n?p.ac:'#38546c')+'" stroke-width="8"/>'}
 for(let u of p.nd){let a=u.n<=n,c=a?p.ac:'#486379',rad=main?43:u.kind==='small'?32:39;
 s+='<g data-step="'+u.n+'" transform="translate('+u.x+' '+u.y+')"><title>'+u.label+'</title><circle r="49" fill="transparent"/>'+(u.kind==='keystone'?'<circle r="'+(main?50:45)+'" fill="#112332" stroke="'+c+'" stroke-width="4"/>':'')+'<circle r="'+rad+'" fill="'+(a?c:'#1a3246')+'" stroke="'+c+'" stroke-width="4"/>'+(u.n===n?'<circle r="'+(main?56:51)+'" stroke="white" stroke-width="5" fill="none"/>':'')+'<text font-size="36" y="-1" fill="'+(a?'#0c1926':'#c7d9e6')+'">'+(u.n?pad(u.n):'起')+'</text></g>'}
 q('chart').innerHTML=s;
 Array.from(q('list').children).forEach((el,i)=>el.className=p.rows[i]===r?'on':'');
 const frame=q('frame'),list=q('list'),on=list.querySelector('.on');
 if(main){
   const h=frame.clientHeight,y=v.y*q('chart').clientHeight/3150;
   if(n===1)frame.scrollTop=frame.scrollHeight;
   else if(y<frame.scrollTop+45||y>frame.scrollTop+h-45)frame.scrollTop=y-h/2;
 }else frame.scrollTop=0;
 if(on&&list.scrollHeight>list.clientHeight){
   const top=on.getBoundingClientRect().top-list.getBoundingClientRect().top;
   if(top<0||top+on.offsetHeight>list.clientHeight)list.scrollTop+=top-list.clientHeight/2+on.offsetHeight/2;
 }
 q('minus').disabled=n===1;q('plus').disabled=n===p.nd.length-1;

}
function show(i){
 selected=i;const p=plots[i];document.body.style.setProperty('--a',p.ac);
 Array.from(q('tabs').children).forEach((e,j)=>e.setAttribute('aria-pressed',i===j));
 q('lead').textContent=p.lead;q('tip').textContent=p.note;q('focus').textContent=p.focus;q('step').max=p.nd.length-1;q('jumps').hidden=i!==0;q('frame').classList.toggle('tall',i===0);q('chart').setAttribute('viewBox',i===0?'0 0 1440 3150':'0 212 1440 1045');q('chart').setAttribute('aria-label',p.title+'節點及連線');
 q('list').innerHTML=p.rows.map(r=>'<button data-step="'+r.end+'"><b>'+pad(r.start)+(r.start===r.end?'':'–'+pad(r.end))+'</b><span><strong>'+r.label+'</strong>　接'+(r.prev?pad(r.prev):'起點')+'<br>'+r.hint+(r.lock?'　<em>需'+r.lock+'</em>':'')+'</span></button>').join('');
 go(steps[i])
}
plots.forEach((p,i)=>{const b=document.createElement('button');b.textContent=p.title;b.onclick=()=>show(i);q('tabs').appendChild(b)});
q('step').oninput=e=>go(+e.target.value);q('minus').onclick=()=>go(steps[selected]-1);q('plus').onclick=()=>go(steps[selected]+1);
for(const k of ['chart','list','jumps'])q(k).onclick=e=>{let a=e.target.closest('[data-step]');if(a&&+a.dataset.step){go(+a.dataset.step);if(k==='list'&&window.innerWidth<=810)q('lead').scrollIntoView({block:'start'})}};
show(0);window.addEventListener('resize',()=>go(steps[selected]))

languagePicker()
