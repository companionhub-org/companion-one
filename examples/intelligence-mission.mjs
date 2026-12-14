// Live independent V3 subprocesses, real canonical disk checkpoints and gzip import.
// All effects are synthetic; no external communications.
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
import {CompanionCore} from '../src/core.mjs';import {PortableCheckpointHost} from '../src/portable-checkpoint.mjs';import {writePortableBundle,readPortableBundle} from '../src/portable-bundle.mjs';import {RemotePort} from '../src/remote-port.mjs';import {StdioTransport} from '../src/stdio-transport.mjs';
const root=mkdtempSync(join(tmpdir(),'one-learning-'));let host;const out=process.argv[2];const result={scope:'independent Node V3 simulated devices, local disk, no physical robot or network',node:process.version,platform:process.platform,stages:[],result:'FAIL'};
const port=(body,regime,receipts)=>new RemotePort(new StdioTransport(process.execPath,[fileURLToPath(new URL('../sdk/learning-lab.mjs',import.meta.url)),body,regime,receipts]),{allow:['communication.speech','communication.notification',body==='source'?'perception.inspect':'mobility.explore']});
const finish=async id=>{const actions=[];for(let i=0;i<30;i++){const a=await host.step(1);if(a&&a.status!=='running')actions.push({action:a.action,status:a.status});if(host.core.goals.find(g=>g.id===id).status==='complete'&&host.idle())return actions;}throw Error('Goal not complete '+id);};
const add=spec=>{const id=host.core.addGoal(spec);host.save();return id;};
const estimate=()=>host.core.learning.estimate(host.core.session.manifest,host.core.actions.find(a=>a.id==='speak'),host.core.time);
try{
 const c=new CompanionCore({id:'learning-lab-agent'});c.learning.setCrossBody(true);c.rememberFact('assignment','Learn a reliable communication channel; carry the survey report');const survey=c.addGoal({label:'Survey source environment',desired:{inspected:true},priority:90});
 const source=join(root,'source'),sourceLog=join(root,'source.jsonl');host=new PortableCheckpointHost(source,{initialState:c.snapshot()});await host.attach(port('source','fault',sourceLog));await finish(survey);const training=[];
 for(let i=0;i<40;i++){const id=add({label:`Training message ${i+1}`,desired:{delivered:true},requires:[survey]});training.push({goal:id,actions:await finish(id),estimate:estimate()});}
 // A target-only prerequisite keeps the mission pending on the source.
 const exploration=add({label:'Explore destination',desired:{explored:true},priority:80});const report=add({label:'Deliver final survey report',desired:{delivered:true},requires:[survey,exploration],priority:70});await host.close();host=null;
 const raw=readFileSync(join(source,'portable-agent-0.json'),'utf8'),bundle=writePortableBundle(raw,{gzip:true}),decoded=readPortableBundle(bundle);const snap=decoded.body.state;
 result.stages.push({stage:'source training',training,bytes:Buffer.byteLength(raw),gzipBytes:bundle.length,learning:snap.learning,completed:snap.goals.filter(x=>x.status==='complete').length,pending:[exploration,report]});
 console.log(`Training: ${training.length} goals; ${training.flatMap(x=>x.actions).filter(x=>x.status==='failed').length} failed attempts; portable state ${bundle.length} bytes.`);
 for(const mode of ['matched','shifted','no-prior']){
  const dir=join(root,mode),receipts=join(root,mode+'.jsonl');mkdirSync(dir);writeFileSync(join(dir,'portable-agent-0.json'),decoded.raw,{mode:0o600});host=new PortableCheckpointHost(dir);assert.deepEqual(host.core.snapshot(),snap);
  if(mode==='no-prior'){host.core.learning.records=[];host.save();}
  await host.attach(port('target',mode==='shifted'?'healthy':'fault',receipts));const before=estimate();const explored=await finish(exploration),first=await finish(report);const trials=[{goal:report,actions:first,estimate:estimate()}];
  for(let i=0;i<11;i++){if(i===5){const checkpoint=host.core.snapshot();await host.close();host=new PortableCheckpointHost(dir);assert.deepEqual(host.core.snapshot(),checkpoint);await host.attach(port('target',mode==='shifted'?'healthy':'fault',receipts));}
   const id=add({label:`Held-out message ${i+1}`,desired:{delivered:true},requires:[exploration]});trials.push({goal:id,actions:await finish(id),estimate:estimate()});}
  const receiptRows=readFileSync(receipts,'utf8').trim().split('\n').map(x=>JSON.parse(x));for(const x of trials)assert.equal(receiptRows.filter(y=>y.goal===x.goal&&y.success).length,1);assert.equal(host.core.identity.id,snap.identity.id);assert.equal(host.core.fact('assignment').value,'Learn a reliable communication channel; carry the survey report');assert(trials.every(x=>host.core.goals.find(g=>g.id===x.goal).status==='complete'));
  const stage={stage:mode,before,explored,trials,completed:trials.length,failed:trials.flatMap(x=>x.actions).filter(x=>x.status==='failed').length,firstAction:first[0],lastAction:trials.at(-1).actions[0],duplicateSuccessfulReceipts:0,restarts:1,receipts:receiptRows};result.stages.push(stage);console.log(`${mode}: ${stage.completed} goals; ${stage.failed} failed attempts; first ${stage.firstAction.action}; last ${stage.lastAction.action}; restart retained state.`);await host.close();host=null;
 }
 result.result='PASS';
}catch(e){result.error=e.stack;console.error(e);process.exitCode=1;}finally{await host?.close();rmSync(root,{recursive:true,force:true});if(out)writeFileSync(out,JSON.stringify(result,null,2)+'\n');}
