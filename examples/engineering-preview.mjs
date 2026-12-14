import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {ProductRuntime} from '../src/product.mjs';
import {PortableCheckpointHost} from '../src/portable-checkpoint.mjs';
import {RemotePort} from '../src/remote-port.mjs';
import {StdioTransport} from '../src/stdio-transport.mjs';
const script=fileURLToPath(new URL('../sdk/terminal_device.py',import.meta.url));
const self=fileURLToPath(import.meta.url);
const port=(dir,id)=>new RemotePort(new StdioTransport(process.env.ONE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),[script,'--id',id,'--receipts',join(dir,'receipts.jsonl')]),{allow:['communication.notification']});
const goal=(c,id)=>c.goals.find(g=>g.id===id);
async function finish(h,id){for(let i=0;i<20&&goal(h.core,id).status!=='complete';i++)await h.step();assert.equal(goal(h.core,id).status,'complete');assert(h.idle());}
async function stage(dir){const h=new PortableCheckpointHost(dir);try{
 const expected=JSON.parse(readFileSync(join(dir,'expected.json'),'utf8'));
 assert.deepEqual(h.core.identity,expected.identity);assert.equal(h.core.fact('preferred channel').value,'text');assert.equal(goal(h.core,expected.report).status,'complete');assert.equal(h.core.time,expected.time);
 assert.deepEqual(h.core.behavior.snapshot(),expected.behavior);assert.deepEqual(h.core.learning.snapshot(),expected.learning);
 await h.attach(port(dir,'terminal-after-restart'));await finish(h,expected.later);
 assert.equal(goal(h.core,expected.unsupported).status,'blocked');
 return {pid:process.pid,identity:h.core.identity,device:h.core.session.manifest.id,goals:h.core.goals.map(({id,status,reason})=>({id,status,reason})),time:h.core.time};
 }finally{await h.close();}}
async function main(){const dir=mkdtempSync(join(tmpdir(),'one-preview-'));const r=new ProductRuntime({seed:false});r.autonomy=false;r.core.identity.id=randomUUID();r.core.rememberFact('preferred channel','text');
 const local=r.core.remember('mobile calibration',{scope:'device',context:'mobile'});
 const env=r.core.remember('Room A note',{scope:'environment',context:'room-a'});
 const inspect=r.core.addGoal({label:'Inspect first environment',desired:{inspected:true},priority:90});
 for(let i=0;i<20&&goal(r.core,inspect).status!=='complete';i++)r.step();assert.equal(goal(r.core,inspect).status,'complete');
 const report=r.core.addGoal({label:'Deliver report',desired:{delivered:true},payload:{text:'Inspection completed in Virtual One'},requires:[inspect],priority:80});
 const unsupported=r.core.addGoal({label:'Explore',desired:{explored:true},priority:100});
 const later=r.core.addGoal({label:'Reminder after restart',desired:{delivered:true},payload:{text:'Same agent, new process'},notBefore:r.core.time+2,priority:60});
 const before=r.core.snapshot();const h=new PortableCheckpointHost(dir,{initialState:before});let expected;
 try{await h.attach(port(dir,'terminal-first'));assert.deepEqual(h.core.identity,before.identity);assert.deepEqual(h.core.behavior.snapshot(),before.behavior);assert.deepEqual(h.core.learning.snapshot(),before.learning);assert(!h.core.memory.some(m=>m.id===local));assert.equal(h.core.memory.find(m=>m.id===env).validity,'out_of_context');assert(h.core.experience.episodes.some(e=>e.goal===inspect&&e.type==='goal.complete'&&e.device==='mobile'));
 await finish(h,report);assert.equal(goal(h.core,unsupported).status,'blocked');assert.equal(goal(h.core,later).status,'pending');
 expected={identity:h.core.identity,report,later,unsupported,time:h.core.time,behavior:h.core.behavior.snapshot(),learning:h.core.learning.snapshot()};writeFileSync(join(dir,'expected.json'),JSON.stringify(expected));
 }finally{await h.close();}
 const child=spawnSync(process.execPath,[self,'--resume',dir],{encoding:'utf8',timeout:30000});assert.equal(child.status,0,child.stderr);const resumed=JSON.parse(child.stdout);assert.notEqual(resumed.pid,process.pid);const receipts=readFileSync(join(dir,'receipts.jsonl'),'utf8').trim().split('\n').map(JSON.parse);assert.deepEqual(receipts.map(x=>x.goal),[report,later]);
 console.log(JSON.stringify({result:'PASS',directory:dir,source:{device:'mobile',inspection:inspect,experienceCount:before.experience.episodes.length},handoff:{device:'terminal-first',identity:expected.identity,report,unsupported,excludedDeviceMemory:local,contextualMemory:env},restart:resumed,receipts},null,2));}
if(process.argv[2]==='--resume')console.log(JSON.stringify(await stage(process.argv[3])));else await main();
