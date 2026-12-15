const clean=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u0008\u000b-\u001f]/g,'').slice(0,n):''
const whole=(n,min,max,fallback=0)=>Number.isInteger(n)&&n>=min&&n<=max?n:fallback
export const chapter=n=>'第'+'一二三四五六'[n-1]+'章'
export const clockModes={run:'章節分段',watch:'碼表',down:'倒數'}
export function makeTrail(raw){
  const visits=new Map()
  const stops=raw.route.map(([area,tasks],i)=>{
    const seen=visits.get(area)||[]
    seen.push(i);visits.set(area,seen)
    return {...raw.zones[area],i,area,tasks,visit:seen.length}
  })
  const acts=Array.from({length:6},(_,i)=>stops.filter(s=>s.act===i+1))
  for(const act of acts)act.forEach((s,i)=>{s.order=i+1;s.size=act.length})
  return {...raw,stops,acts,visits}
}
export function restorePlan(raw,trail){
  const p=raw||{},stopCount=trail.stops.length
  const checked=new Set(Array.isArray(p.checked)?p.checked:[])
  const keys=trail.stops.flatMap(s=>s.tasks.map((_,j)=>s.i+'.'+j))
  const notes={}
  for(const {i} of trail.stops)if(p.notes?.[i])notes[i]=clean(p.notes[i],320)
  const gems=Array.isArray(p.gems)?p.gems.slice(0,40).flatMap(g=>{
    if(!Array.isArray(g)||!whole(g[1],1,100)||!trail.gems.some(([name])=>name===g[0]))return []
    return [[g[0],g[1],clean(g[2],55),g[3]===true]]
  }):[]
  return {name:clean(p.name,30).trim()||'我的旅程',job:trail.classes.includes(p.job)?p.job:'',
    level:whole(p.level,1,100),index:whole(p.index,0,stopCount-1),checked:keys.filter(k=>checked.has(k)),notes,gems}
}
export function complete(plan,s){
  return s.tasks.every((_,j)=>plan.checked.includes(s.i+'.'+j))
}
export function mark(plan,s,value){
  const all=new Set(plan.checked)
  s.tasks.forEach((_,n)=>value?all.add(s.i+'.'+n):all.delete(s.i+'.'+n))
  plan.checked=[...all]
}
export function findStop(trail,id,index){
  const area=Object.hasOwn(trail.aliases,id)?trail.aliases[id]:id
  const zone=Object.hasOwn(trail.zones,area)?trail.zones[area]:null
  if(!zone)return null
  const ids=trail.visits.get(area)
  if(!ids)return {...zone,area,i:-1}
  // 同一區有來回行程。已抵達第二次時不要跳回第一次，重新經過舊區也不猜成下一章。
  const hit=ids.find(n=>n>=index)??ids.at(-1)
  return trail.stops[hit]
}
export function selectStop(trail,plan,code,last){
  const current=trail.stops[plan.index]
  const anchor=Number.isInteger(last)&&last>=0&&last<trail.stops.length?last:plan.index
  const zone=findStop(trail,code,anchor)
  if(!zone||zone.i<0)return {zone,index:plan.index}
  if(zone.area==='G6_1'&&current.act===6&&current.area!=='G6_1'){
    const left=trail.acts[5].find(s=>['G6_2','G6_3','G6_4'].includes(s.area)&&!complete(plan,s))
    return {zone,index:left?.i??trail.visits.get('G6_5')[0],hub:true}
  }
  return {zone,index:zone.i}
}
export function searchStops(trail,query,act,onlyPending,plan){
  const q=query.trim().toLowerCase()
  return (q?trail.stops:trail.acts[act-1]).filter(s=>(!onlyPending||!complete(plan,s))&&
    (!q||[s.name,s.area,...s.tasks,...s.bosses,plan.notes[s.i]].join(' ').toLowerCase().includes(q)))
}
export function nextGem(plan){
  const rows=plan.gems.filter(r=>!r[3]).sort((a,b)=>a[1]-b[1])
  return rows[0]
}
export function newClock(mode='run',duration=300000){
  return {mode:Object.hasOwn(clockModes,mode)?mode:'run',duration:whole(duration,1000,86400000,300000),
    started:0,elapsed:0,status:'idle',splits:[],automatic:false}
}
function validSplits(list){
  const out=[]
  for(const n of (Array.isArray(list)?list.slice(0,6):[])){
    if(!Number.isInteger(n)||n<0||n<(out.at(-1)||0))break
    out.push(n)
  }
  return out
}
export function readClock(raw,now=Date.now()){
  const clock=newClock(raw?.mode,raw?.duration)
  if(!raw)return clock
  clock.automatic=raw.automatic===true
  clock.status=['idle','running','paused','done'].includes(raw.status)?raw.status:'idle'
  clock.elapsed=whole(raw.elapsed,0,Number.MAX_SAFE_INTEGER)
  clock.started=whole(raw.started,0,now,now)
  if(clock.status==='running'&&!clock.started)clock.status='paused'
  clock.splits=clock.mode==='run'?validSplits(raw.splits):[]
  if(clock.status==='idle')Object.assign(clock,{splits:[],elapsed:0,started:0})
  if(clock.splits.length===6)clock.status='done'
  return clock
}
export function clockTime(clock,now=Date.now()){
  const raw=clock.elapsed+(clock.status==='running'?Math.max(0,now-clock.started):0)
  return Math.max(raw,clock.splits.at(-1)||0)
}
export function displayMs(clock,now=Date.now()){
  const ms=clockTime(clock,now)
  return clock.mode==='down'?Math.max(0,clock.duration-ms):ms
}
export function formatTime(ms,fine=false){
  const time=Math.max(0,Math.floor(ms)),s=Math.floor(time/1000)
  const pad=n=>String(n).padStart(2,'0')
  const clock=pad(Math.floor(s/3600))+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60)
  return fine?clock+'.'+String(time%1000).padStart(3,'0'):clock
}
export function changeClock(clock,action,now=Date.now()){
  if(action==='reset'){
    const {mode,duration,automatic}=clock
    Object.assign(clock,newClock(mode,duration),{automatic})
    return true
  }
  if(action==='start'&&['idle','paused'].includes(clock.status)){
    clock.started=now;clock.status='running';return true
  }
  if(clock.status==='running'&&clock.mode==='down'&&displayMs(clock,now)===0){
    clock.status='done';clock.elapsed=clock.duration;return true
  }
  if(action==='pause'&&clock.status==='running'){
    clock.elapsed=clockTime(clock,now);clock.status='paused';return true
  }
  if(action==='undo'&&clock.mode==='run'&&['running','paused'].includes(clock.status)&&clock.splits.length){
    clock.splits.pop();return true
  }
  if(clock.status!=='running')return false
  if(action==='split'&&clock.mode==='run'&&clock.splits.length<6){
    const elapsed=clockTime(clock,now)
    if(elapsed<=(clock.splits.at(-1)||0))return false
    clock.splits.push(elapsed)
    if(clock.splits.length===6){clock.status='done';clock.elapsed=elapsed}
    return true
  }
  if(action==='finish'&&clock.mode==='watch'){
    clock.elapsed=clockTime(clock,now);clock.status='done';return true
  }
  return false
}
export function autoSplit(clock,lastAct,zone,initial,now=Date.now()){
  // 只在確實觀察到連續跨章時記錄。選單預覽、重新連結、傳回舊章和跳章均無效。
  if(initial||clock.mode!=='run'||!clock.automatic||clock.status!=='running'||
    !zone||zone.i<0||lastAct!==clock.splits.length+1||zone.act!==lastAct+1||zone.order!==1)return false
  return changeClock(clock,'split',now)
}
export function finishEntry(clock,name,at=Date.now()){
  if(clock.status!=='done')return null
  return {mode:clock.mode,name:clean(name,30),at,duration:clock.elapsed,splits:[...clock.splits]}
}
export function validHistory(list){
  if(!Array.isArray(list))return []
  return list.slice(0,40).flatMap(entry=>{
    if(!entry||!Object.hasOwn(clockModes,entry.mode)||!whole(entry.at,1,8640000000000000)||!whole(entry.duration,1,Number.MAX_SAFE_INTEGER))return []
    const splits=validSplits(entry.splits)
    if(entry.mode==='run'&&(splits.length!==6||splits[5]!==entry.duration))return []
    return [{mode:entry.mode,name:clean(entry.name,30),duration:entry.duration,at:entry.at,splits}]
  })
}
export const fastest=rows=>rows.filter(r=>r.mode==='run'&&r.splits.length===6).reduce((p,r)=>!p||p.duration>r.duration?r:p,null)
