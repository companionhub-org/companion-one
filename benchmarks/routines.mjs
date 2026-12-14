// Deterministic logical-time benchmark; no real-time delivery or hardware claims.
import {CompanionCore} from '../src/core.mjs';
import {ProductRuntime} from '../src/product.mjs';
import {Dialogue} from '../src/dialogue.mjs';
import {captureCheckpoint,restoreCheckpoint} from '../src/checkpoint.mjs';
let receipt=null,deliveries=0;const c=new CompanionCore();
const a={describe:()=>({id:'bench',environment:'bench',capabilities:['communication.notification']}),observe:()=>({facts:{}}),goalFacts:id=>({delivered:receipt===id}),authorize:()=>true,execute:(action,g)=>{deliveries++;receipt=g.id;return {ok:true};},cancel:()=>{}};
c.attach(a);c.routines.add(c,{id:'periodic',period:10,kind:'say',text:'Check'});
let maxGoals=0;for(let i=1;i<=1000;i++){c.tick(i*10);maxGoals=Math.max(maxGoals,c.goals.length);c.tick(i*10+.25);}
let r=new ProductRuntime({seed:false});r.autonomy=false;r.migrate('desktop');new Dialogue(r).respond('routine add check every 10s say Check');new Dialogue(r).respond('routine add room every 10s inspect');
for(let i=0;i<200;i++)r.step();r=restoreCheckpoint(captureCheckpoint(r));for(let i=0;i<250;i++)r.step();
console.log(JSON.stringify({scenario:'explicit routines; deterministic logical time, not wall time',mock:{scheduled:1000,logicalSeconds:c.time,deliveries,maxGoals,retainedGoals:c.goals.length,episodes:c.experience.episodes.length,counters:c.routines.row('periodic').counts,snapshotBytes:Buffer.byteLength(JSON.stringify(c.snapshot()))},simulator:{logicalSeconds:r.core.time,checkpointRestoredAt:50,routines:r.core.routines.snapshot().rows,retainedGoals:r.core.goals.length,retainedReceipts:r.ledger.size,retainedInspectionEvidence:r.adapter.inspections.size}},null,2));
