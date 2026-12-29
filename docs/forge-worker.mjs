import {simulate} from './forge-engine.mjs'
import {planForge} from './forge-plan.mjs'
import {compareStarts,sortStarts} from './forge-compare.mjs'
import {forecast} from './forge-forecast.mjs'
self.onmessage=({data:{pool,prices,jobs,plan,scout,estimate}})=>{
 try{
  if(estimate){
   const result=forecast(estimate.state,pool,prices,estimate.options,progress=>self.postMessage({progress}))
   return self.postMessage({result})
  }
  if(scout){
   const rows=[...(scout.previous||[])]
   for(let i=0;i<scout.candidates.length;i+=5){
    rows.push(...compareStarts(scout.candidates.slice(i,i+5),prices,scout.options))
    if(i+5<scout.candidates.length)self.postMessage({progress:rows.length})
   }
   return self.postMessage({ranked:sortStarts(rows)})
  }
  if(plan){
   if(plan.startJobs){
    const starts={}
    for(const {id,state} of plan.startJobs)starts[id]=simulate(state,pool,prices,{trials:100,limit:300,grade:state.grade,directed:state.directed,chaos:state.chaos})
    return self.postMessage({starts})
   }
   return self.postMessage({plan:planForge(plan.s,pool,prices,plan.options)})
  }
  for(const j of jobs)self.postMessage({name:j.name,sim:simulate(j.state,pool,prices,j.options)})
  self.postMessage({done:true})
 }catch(e){self.postMessage({error:e.message})}
}
