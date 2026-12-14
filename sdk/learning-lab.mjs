// Independent local V3 simulation for observable learning. No imports from One.
// The failure regime is private to the adapter, not included in observations.
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {appendFileSync} from 'node:fs';
const [body,regime,receipts]=process.argv.slice(2);
if(!['source','target'].includes(body)||!['fault','healthy'].includes(regime)||!receipts)throw Error('Usage: learning-lab.mjs source|target fault|healthy disposable-receipts.jsonl');
const actions={speak:'communication.speech',notify:'communication.notification',...(body==='source'?{inspect:'perception.inspect'}:{explore:'mobility.explore'})};
const caps=Object.values(actions),manifest={protocol:3,id:`learning-${body}`,environment:`learning-${body}-room`,session:randomUUID(),capabilities:caps,permissions:caps};
let seq=-1,last=0,lastOperation=0,op=null,evidence={};
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
 let id=null;try{
  if(Buffer.byteLength(line)>262144)throw Error('Oversized request');const r=JSON.parse(line);id=r.id;if(r.v!==3||!Number.isSafeInteger(id)||id<=last)throw Error('Invalid request');last=id;const p=r.params;
  if(r.method==='hello'){if(seq!==-1)throw Error('Already connected');}
  else if(seq<0)throw Error('Handshake required');
  else if(r.method==='poll'){
   const wanted=new Set(p.goals.map(g=>g.id));evidence=Object.fromEntries(Object.entries(evidence).filter(([k])=>wanted.has(k)));
   if(op?.status==='running'){
    const success=op.action!=='speak'||regime==='healthy';
    appendFileSync(receipts,JSON.stringify({body,goal:op.goal,action:op.action,success})+'\n',{mode:0o600});
    if(success){evidence[op.goal]={[op.action==='inspect'?'inspected':op.action==='explore'?'explored':'delivered']:true};op.status='succeeded';}
    else Object.assign(op,{status:'failed',reason:'synthetic_channel_fault'});
   }
  }else if(r.method==='execute'){
   const n=Number(p.operation?.slice(3));if(op||!Object.hasOwn(actions,p.action)||p.capability!==actions[p.action]||p.operation!==`op-${n}`||!Number.isSafeInteger(n)||n<=lastOperation||!/^g\d+$/.test(p.goal.id))throw Error('Unsupported or duplicate operation');
   lastOperation=n;op={id:p.operation,goal:p.goal.id,action:p.action,status:'running'};
  }else if(r.method==='cancel'){if(op&&op.id!==p.operation)throw Error('Wrong cancellation');op=null;}
  else throw Error('Unknown method');
  console.log(JSON.stringify({v:3,id,ok:true,result:{seq:++seq,manifest,observation:{facts:{userNear:true}},evidence,operation:op}}));
 }catch(e){console.log(JSON.stringify({v:3,id,ok:false,error:String(e.message).slice(0,200)}));}
}
