// Paired synthetic environments; training/assessment draws are disjoint and hidden from Core.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {CompanionCore,DEFAULT_ACTIONS} from '../src/core.mjs';
const scenarios={delivery:{cheap:'speak',fallback:'notify',desired:{delivered:true},caps:['communication.speech','communication.notification']},search:{cheap:'scan_target',fallback:'search_target',desired:{targetObserved:true},caps:['perception.scanTarget','mobility.searchTarget']}};
const methods=['previous-fresh','previous-local','previous-transfer','new-fresh','new-local','new-transfer','new-transfer-off','no-learning','static-fallback'];
const conditions=['matched','shifted','reversal'];
const draw=(...parts)=>createHash('sha256').update(parts.join('|')).digest().readUInt32BE(0)/2**32;
class LabBody {
 constructor({scenario,body,phase,seed,condition}){Object.assign(this,{scenario,body,phase,seed,condition});this.spec=scenarios[scenario];this.evidence=new Map();this.attempts=new Map();this.rows=[];this.items=new Map();}
 describe(){return {id:`lab-${this.body}`,environment:`${this.scenario}-${this.body}-${this.phase==='train-local'?'assessment':this.phase==='train-source'?'training':'assessment'}`,capabilities:[...this.spec.caps,'perception.inspect',this.body==='source'?'energy.dock':'mobility.explore']};}
 observe(){return {facts:{userNear:true}};}
 goalFacts(id){return this.evidence.get(id)??{};}
 authorize(a){return this.describe().capabilities.includes(a.capability);}
 execute(a,g){const item=this.items.get(g.id),key=`${item}:${a.id}`,attempt=(this.attempts.get(key)??0)+1;this.attempts.set(key,attempt);
  const probability=a.id===this.spec.cheap?(this.phase==='train-source'?0.1:this.condition==='shifted'?0.95:this.condition==='reversal'&&this.phase==='assessment'&&item>=8?0.95:0.1):a.id===this.spec.fallback?0.97:1;
  const ok=draw(this.seed,this.scenario,this.phase,item,a.id,attempt)<probability;this.rows.push({item,goal:g.id,action:a.id,attempt,ok});
  if(ok){this.evidence.set(g.id,{...this.goalFacts(g.id),...a.effects});return {ok:true};}return {ok:false,reason:'synthetic_channel_failure'};
 }
}
function runItems(c,a,n,{assessment=false,restart=false}={}){let completed=0,goals=0,steps=0,restores=0;const start=performance.now();let first=null;
 for(let i=0;i<n;i++){
  if(restart&&i===Math.floor(n/2)){const snap=c.snapshot();c=c.constructor.restore(snap,{actions:c.actions});assert.deepEqual(c.snapshot(),snap);c.attach(a);restores++;}
  const deps=[];if(assessment){const pre=c.addGoal({label:`Survey item ${i}`,desired:{inspected:true},priority:80});a.items.set(pre,i);deps.push(pre);goals++;}
  const id=c.addGoal({label:`Process item ${i}`,desired:a.spec.desired,requires:deps,priority:70});a.items.set(id,i);goals++;
  if(i===0)first=c.learning.estimate(a.describe(),c.actions.find(x=>x.id===a.spec.cheap),c.time);
  for(let j=0;j<40&&c.goals.find(g=>g.id===id).status!=='complete';j++){c.tick();steps++;}
  if(c.goals.find(g=>g.id===id).status==='complete')completed++;else c.cancelGoal(id,'evaluation_limit');
 }
 const last=c.learning.estimate(a.describe(),c.actions.find(x=>x.id===a.spec.cheap),c.time);
 return {core:c,completed,goals,steps,restores,ms:performance.now()-start,first,last,actions:a.rows.length,errors:a.rows.filter(x=>!x.ok).length,cheap:a.rows.filter(x=>x.action===a.spec.cheap).length,fallback:a.rows.filter(x=>x.action===a.spec.fallback).length,nominalCost:a.rows.reduce((sum,x)=>sum+DEFAULT_ACTIONS.find(a=>a.id===x.action).cost,0),rows:a.rows};
}
export function trial(Old,method,scenario,condition,seed){const previous=method.startsWith('previous'),C=previous?Old:CompanionCore;let c=new C({id:`agent-${seed}`});const spec=scenarios[scenario];
 const fresh=method.endsWith('fresh')||['static-fallback','no-learning'].includes(method),local=method.endsWith('local');
 if(!previous)c.learning.setCrossBody(!['static-fallback','no-learning'].includes(method));else c.learning.setTransfer(true);
 if(method==='no-learning')c.learning.setEnabled(false);
 if(method==='static-fallback'){c.learning.setEnabled(false);c.actions.find(a=>a.id===spec.cheap).cost=20;}
 c.rememberFact('mission','Observe and process independent items');let training=null;
 if(!fresh){const body=local?'target':'source',phase=local?'train-local':'train-source';const a=new LabBody({scenario,body,phase,condition,seed});c.attach(a);const t=runItems(c,a,64);training={completed:t.completed,actions:t.actions,errors:t.errors,cheap:t.cheap,rows:t.rows};c=t.core;}
 // Hold evaluation time constant for cold agents; carry complete portable state for trained ones.
 if(fresh){c.time=128;c.behavior.advance(128);}
 const snapshot=c.snapshot(),actions=c.actions;
 // Ablation: retain all training history/other state, remove only foreign reliability records.
 if(method==='new-transfer-off')snapshot.learning.records=snapshot.learning.records.filter(r=>r.device!=='lab-source');const started=performance.now();c=C.restore(snapshot,{actions});const restoreMs=performance.now()-started;
 const a=new LabBody({scenario,body:'target',phase:'assessment',condition,seed});c.attach(a);const t=runItems(c,a,16,{assessment:true,restart:true});assert.equal(t.core.identity.id,snapshot.identity.id);assert.equal(t.core.fact('mission').value,'Observe and process independent items');assert.equal(t.core.goals.filter(g=>snapshot.goals.some(x=>x.id===g.id&&x.status==='complete')&&g.status!=='complete').length,0);
 const {core,...result}=t;return {method,scenario,condition,seed,training,restoreMs,finalGoals:core.goals.filter(g=>g.status==='complete').length,learningRecords:core.learning.records.length,...result};}
const median=x=>{const a=[...x].sort((a,b)=>a-b);return (a[Math.floor((a.length-1)/2)]+a[Math.ceil((a.length-1)/2)])/2;};
export async function main(){const args=process.argv.slice(2),get=(key,def)=>args.includes(key)?args[args.indexOf(key)+1]:def;const baseline=get('--baseline',null);if(!baseline)throw Error('Pass --baseline exact Agent Continuity source directory');const {CompanionCore:Old}=await import(pathToFileURL(resolve(baseline,'src/core.mjs')));const seeds=Number(get('--seeds','12')),startSeed=Number(get('--start-seed','101'));if(!Number.isSafeInteger(startSeed)||startSeed<1)throw Error('Bad seed start');if(!Number.isInteger(seeds)||seeds<1||seeds>100)throw Error('Bad seed count');const rows=[];
 for(const scenario of Object.keys(scenarios))for(const condition of conditions)for(let seed=startSeed;seed<startSeed+seeds;seed++)for(const method of (seed%2?methods:[...methods].reverse()))rows.push(trial(Old,method,scenario,condition,seed));
 const summary=[];for(const scenario of Object.keys(scenarios))for(const condition of conditions)for(const method of methods){const r=rows.filter(x=>x.scenario===scenario&&x.condition===condition&&x.method===method);const sum=k=>r.reduce((a,x)=>a+x[k],0);summary.push({scenario,condition,method,runs:r.length,completed:sum('completed'),tasks:r.length*16,actions:sum('actions'),errors:sum('errors'),cheap:sum('cheap'),fallback:sum('fallback'),steps:sum('steps'),nominalCost:sum('nominalCost'),firstTaskErrors:r.reduce((a,x)=>a+x.rows.filter(y=>y.item===0&&!y.ok).length,0),firstHalfErrors:r.reduce((a,x)=>a+x.rows.filter(y=>y.item<8&&!y.ok).length,0),secondHalfErrors:r.reduce((a,x)=>a+x.rows.filter(y=>y.item>=8&&!y.ok).length,0),medianMs:median(r.map(x=>x.ms)),medianRestoreMs:median(r.map(x=>x.restoreMs)),trainingActions:r.reduce((a,x)=>a+(x.training?.actions??0),0),trainingErrors:r.reduce((a,x)=>a+(x.training?.errors??0),0)});}
 const report={scope:'synthetic synchronous adapters; matched, shifted and reversal; paired seeds; 64 training tasks, 16 held-out two-goal assessment tasks; training and assessment use disjoint keyed draws; no network or hardware',node:process.version,platform:process.platform,arch:process.arch,seeds,startSeed,summary,rows};writeFileSync(get('--out','reports/intelligence/learning.json'),JSON.stringify(report,null,2)+'\n');console.table(summary.map(({scenario,condition,method,completed,actions,errors,cheap,medianMs})=>({scenario,condition,method,completed,actions,errors,cheap,ms:medianMs.toFixed(2)})));}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
