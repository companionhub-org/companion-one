// Deterministic synthetic fault benchmark; not physical hardware or a comparative research result.
import {CompanionCore} from '../src/core.mjs';
import {VirtualAdapter} from '../src/adapters.mjs';
export function runTrial(enabled,{tasks=20,fault=true}={}){
 const c=new CompanionCore(), a=new VirtualAdapter('desktop');c.attach(a);c.learning.setEnabled(enabled);
 const execute=a.execute.bind(a);let failures=0,attempts=0,notifications=0,completed=0;
 a.execute=(action,goal)=>{attempts++;if(action.id==='speak'&&fault){failures++;return {ok:false,reason:'synthetic_speech_fault'};}if(action.id==='notify')notifications++;return execute(action,goal);};
 for(let i=0;i<tasks;i++){
  const id=c.addGoal({label:`Trial ${i+1}`,desired:{delivered:true}});
  for(let j=0;j<10&&c.goals.find(g=>g.id===id).status!=='complete';j++)c.tick();
  if(c.goals.find(g=>g.id===id).status==='complete')completed++;
 }
 return {learning:enabled,tasks,completed,attempts,failedDispatches:failures,notifications,ticks:c.time};
}
if(process.argv[1]&&import.meta.url===new URL(`file://${process.argv[1]}`).href)console.log(JSON.stringify({scenario:'20 sequential delivery goals; speech always fails; notification always succeeds',baseline:runTrial(false),adaptive:runTrial(true),healthyBaseline:runTrial(false,{fault:false}),healthyAdaptive:runTrial(true,{fault:false})},null,2));
