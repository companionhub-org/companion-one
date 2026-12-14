import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {CompanionCore} from '../src/core.mjs';
import {VirtualAdapter} from '../src/adapters.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
export const envelope=state=>{const body={format:'one-portable-checkpoint',generation:0,dirty:false,state};return JSON.stringify({body,sha256:hash(JSON.stringify(body))});};
export function stateFixture(facts,goals){const c=new CompanionCore({id:'scale-fixture'});for(let i=0;i<facts;i++)c.rememberFact('sample '+i,`synthetic observation ${i} token ${hash('sample-'+i)} tag ${i%19}`);let dep=null;for(let i=0;i<goals;i++)dep=c.addGoal({label:'Chain goal '+i,desired:{inspected:true},requires:dep?[dep]:[],notBefore:100000});return c.snapshot();}
class ReplayAdapter extends VirtualAdapter{
 constructor(receipts){super('mobile');this.receipts=receipts;this.cursor=0;}
 execute(a,g){const r=this.receipts[this.cursor++];assert.deepEqual({goal:g.id,action:a.id}, {goal:r.goal,action:r.action});assert.equal(r.inspected,true);this.inspections.add(g.id);this.calls.push({goal:g.id,action:a.id});return {ok:true};}
}
const observation=i=>({key:'site '+i,value:`observed ${i%7} items; sample ${hash('survey-'+i)}`});
const historicalSpec=i=>({label:'Inspect site '+i,desired:{inspected:true},priority:80});
function pending(c){const t=c.time+1,previous=c.goals.at(-1).id;const report=c.addGoal({label:'Report survey',desired:{delivered:true},requires:[previous],payload:{text:'Survey complete'},notBefore:t,priority:90});const inspect=c.addGoal({label:'Inspect destination',desired:{inspected:true},scope:'environment',context:'room-b',requires:[report],priority:80,notBefore:t});const final=c.addGoal({label:'Deliver final report',desired:{delivered:true},requires:[inspect],priority:70,notBefore:t});const dock=c.addGoal({label:'Independent recharge',desired:{charged:true},priority:50,notBefore:t});return [report,inspect,final,dock];}
function initial(C){const c=new C({id:'mission-agent'});c.rememberFact('assignment','survey, report, inspect destination, report, recharge');return c;}
export function history(C,n,{records=null,mode='source'}={}){
 const c=initial(C),adapter=mode==='replay'?new ReplayAdapter(records.map(x=>x.receipt)):new VirtualAdapter('mobile');c.attach(adapter);const events=[];
 for(let i=0;i<n;i++){const input=records?.[i]?.input??historicalSpec(i),id=c.addGoal(input);c.tick(c.time+1);assert.equal(c.goals.at(-1).status,'complete');assert(adapter.inspections.has(id));const f=records?.[i]?.fact??observation(i);c.rememberFact(f.key,f.value);events.push({input,receipt:{goal:id,action:'inspect',inspected:true},fact:f});}
 const ids=pending(c);return {c,events,ids,recomputed:adapter.calls.length};
}
export function continuation(c,ids,n){const destination=new VirtualAdapter('desktop');c.attach(destination);for(let i=0;i<12;i++){c.tick(c.time+1);if(ids.slice(0,3).every(id=>c.goals.find(g=>g.id===id)?.status==='complete'))break;}assert.equal(c.goals.find(g=>g.id===ids[3]).status,'blocked');const pet=new VirtualAdapter('pet');c.attach(pet);for(let i=0;i<10;i++){c.tick(c.time+1);if(c.goals.find(g=>g.id===ids[3])?.status==='complete')break;}return {missionCompleted:ids.every(id=>c.goals.find(g=>g.id===id)?.status==='complete'),factsVerified:Array.from({length:n},(_,i)=>observation(i)).filter(f=>c.fact(f.key)?.value===f.value).length,newActions:destination.calls.length+pet.calls.length,goalsComplete:c.goals.filter(g=>g.status==='complete').length};}
