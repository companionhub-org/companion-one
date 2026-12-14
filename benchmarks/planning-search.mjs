// Reproducible synthetic benchmark: prior planner (same bounded uniform-cost algorithm)
// versus relevance closure + deduplicated heap. Cost/expanded nodes, not hardware timing.
import {plan} from '../src/core.mjs';
const matches=(state, required)=>Object.entries(required).every(([k,v])=>state[k]===v);
const keyOf=state=>JSON.stringify(Object.entries(state).sort(([a],[b])=>a.localeCompare(b)));
function previousPlan(facts,desired,actions,capabilities,blocked=[],limit=512){
 const allowed=actions.filter(a=>capabilities.includes(a.capability)&&!blocked.includes(a.id));
 const queue=[{facts:{...facts},steps:[],cost:0}];const best=new Map();let expanded=0;
 while(queue.length&&expanded<limit){queue.sort((a,b)=>a.cost-b.cost||a.steps.length-b.steps.length);const node=queue.shift(),key=keyOf(node.facts);if(best.has(key)&&best.get(key)<=node.cost)continue;best.set(key,node.cost);expanded++;
  if(matches(node.facts,desired))return {steps:node.steps,cost:node.cost,expanded};
  for(const a of allowed){if(!matches(node.facts,a.pre))continue;const next={...node.facts,...a.effects};if(keyOf(next)===key)continue;queue.push({facts:next,steps:[...node.steps,a.id],cost:node.cost+a.cost});}}
 return {steps:null,cost:null,expanded,reason:queue.length?'search_limit':'unreachable'};
}
const action=(id,pre,effects,cost)=>({id,capability:'test',pre,effects,cost});
const results=[0,4,8,12,18].map(n=>{const actions=[...Array.from({length:n},(_,i)=>action('noise'+i,{}, {['noise'+i]:true},.1)),action('prepare',{}, {ready:true},2),action('finish',{ready:true},{done:true},3),action('direct',{}, {done:true},10)];return {irrelevantActions:n,prior:previousPlan({}, {done:true},actions,['test']),current:plan({}, {done:true},actions,['test'])};});
console.log(JSON.stringify({scenario:'Synthetic symbolic goals; unrelated positive writes; identical 512 expansion budget. No physical experiment.',results},null,2));
