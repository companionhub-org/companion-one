import test from 'node:test';
import assert from 'node:assert/strict';
import {BehaviorModel} from '../src/behavior.mjs';
import {CompanionCore} from '../src/core.mjs';
import {ProductRuntime} from '../src/product.mjs';
const rt=()=>new ProductRuntime({seed:false});
const until=(r,fn,max=400)=>{for(let i=0;i<max;i++){r.step();if(fn())return;}throw Error('condition not reached');};
const open=g=>!['complete','expired','cancelled'].includes(g.status);
const initiative=(r,kind)=>r.core.goals.find(g=>g.initiative===kind);
test('V0.6: curiosity changes actual autonomous goal selection',()=>{
 const a=rt(),b=rt();a.command('личность любопытство 1');b.command('personality curiosity 0');a.step();b.step();assert(initiative(a,'explore'));assert.equal(a.core.session.last.action,'explore');assert(initiative(b,'inspect'));assert.equal(b.core.session.last.action,'inspect');
});
test('V0.6: caution can raise charge threshold but cannot lower the default floor',()=>{
 const a=rt(),b=rt();a.core.behavior.setTrait('caution',1);b.core.behavior.setTrait('caution',0);a.adapter.body.energy=35;b.adapter.body.energy=35;a.addReminder('user task');a.step();b.step();assert.equal(a.core.session.last.action,'dock');assert(initiative(a,'recharge'));assert.equal(b.core.behavior.rechargeThreshold,30);assert(!initiative(b,'recharge'));
});
test('V0.6: explicit feasible user goal preempts noncritical initiative even at low numeric priority',()=>{
 const r=rt();r.step();const id=r.core.addGoal({label:'user requested inspection',desired:{inspected:true},priority:1});r.step();assert.equal(r.core.session.last.goal,id);assert.equal(r.core.session.last.action,'inspect');
});
test('V0.6: disabling autonomy cancels initiative before additional motion',()=>{
 const r=rt();until(r,()=>r.adapter.body.velocity>0);const pose={...r.adapter.body.pose};r.autonomy=false;r.step();assert.deepEqual(r.adapter.body.pose,pose);assert.equal(initiative(r,'explore').status,'cancelled');assert(!r.core.goals.some(g=>g.initiative&&open(g)));r.addReminder('explicit');r.step();assert(r.core.session.last);
});
test('V0.6: channel preference changes chosen action and transfers between bodies',()=>{
 const r=rt();r.autonomy=false;r.migrate('desktop');r.command('канал уведомление');const id=r.addReminder('one');r.step();assert.equal(r.ledger.get(id).channel,'notify');r.migrate('mobile');assert.equal(r.core.behavior.communication,'notification');const next=r.addReminder('two');until(r,()=>r.ledger.has(next));assert.equal(r.ledger.get(next).channel,'speak');
});
test('V0.6: soft channel preference never grants unavailable or denied capabilities',()=>{
 const r=rt();r.autonomy=false;r.migrate('desktop');r.command('channel notification');r.adapter.denied.add('communication.notification');const id=r.addReminder('fallback');r.step();assert.equal(r.core.session.last.reason,'preflight_denied');assert.equal(r.ledger.size,0);until(r,()=>r.ledger.has(id));assert.equal(r.ledger.get(id).channel,'speak');assert(!r.adapter.calls.some(a=>a.action==='notify'));
});
test('V0.6: default does not initiate social messages; opt-in and cooldown are enforced',()=>{
 const r=rt();r.migrate('desktop');for(let i=0;i<100;i++)r.step();assert.equal(r.ledger.size,0);r.command('social on');r.core.behavior.setTrait('sociability',1);until(r,()=>r.ledger.size===1);const at=r.core.behavior.lastSocialAt;assert(at!==null);for(let i=0;i<200;i++)r.step();assert.equal(r.ledger.size,1);assert.equal(r.core.behavior.lastSocialAt,at);
});
test('V0.6: social cooldown and user preferences survive migration and snapshot without invalid device receipts',()=>{
 const r=rt();r.migrate('desktop');r.command('social on');r.command('personality sociability 1');r.command('channel notification');r.addReminder('persistent explicit task');until(r,()=>r.ledger.size===2);const at=r.core.behavior.lastSocialAt,state=JSON.parse(JSON.stringify(r.save()));assert.equal(state.receipts.length,1);r.load(state);assert.equal(r.core.behavior.lastSocialAt,at);r.migrate('mobile');r.migrate('desktop');assert.equal(r.core.identity.id,'one-001');assert.equal(r.core.behavior.communication,'notification');assert.equal(r.ledger.size,1);for(let i=0;i<80;i++)r.step();assert.equal(r.ledger.size,1);assert.equal(r.core.behavior.lastSocialAt,at);
});
test('V0.6: social initiative is suppressed for absent user and revocable before retry',()=>{
 const r=rt();r.migrate('desktop');r.command('social on');r.core.behavior.setTrait('sociability',1);r.adapter.setPresence(false);for(let i=0;i<8;i++)r.step();assert(!initiative(r,'social'));r.adapter.setPresence(true);r.adapter.denied.add('communication.notification');r.adapter.denied.add('communication.speech');until(r,()=>!!initiative(r,'social'));assert.equal(r.ledger.size,0);r.adapter.setPresence(false);r.step();assert.equal(initiative(r,'social').status,'cancelled');r.command('social off');r.adapter.setPresence(true);for(let i=0;i<300;i++)r.step();assert.equal(r.ledger.size,0);
});
test('V0.6: simulated appraisal is bounded, decays, and affects optional activity scores',()=>{
 const b=new BehaviorModel(),m={id:'body',environment:'room',capabilities:['mobility.explore','perception.inspect']},obs={facts:{},telemetry:{energy:80}};assert.equal(b.initiatives(0,m,obs,[],{})[0].kind,'explore');for(let i=0;i<20;i++)b.feedback(i,'failed');assert.equal(b.affect.frustration,1);assert.equal(b.initiatives(19,m,obs,[],{})[0].kind,'inspect');b.advance(1000);assert(b.affect.frustration<1e-5);assert(b.affect.valence>-1e-5);assert.equal(b.initiatives(1000,m,obs,[],{})[0].kind,'explore');
});
test('V0.6: running actions do not count as emotional feedback; verified result does',()=>{
 const r=rt();r.autonomy=false;const id=r.addReminder('go');r.step();assert.equal(r.core.session.last.status,'running');assert.equal(r.core.behavior.affect.valence,0);until(r,()=>r.ledger.has(id));assert(r.core.behavior.affect.valence>0);
});
test('V0.6: snapshots roundtrip profile and validate malformed fields; legacy snapshots receive defaults',()=>{
 const r=rt();r.command('personality caution 0.9');r.command('social on');r.command('channel speech');r.step();const state=r.save(),old=r.core;const corrupt=structuredClone(state);corrupt.state.behavior.profile.caution=1.1;assert.throws(()=>r.load(corrupt));assert.equal(r.core,old);const corrupt2=structuredClone(state);corrupt2.state.behavior.lastSocialAt=999;assert.throws(()=>r.load(corrupt2));r.load(JSON.parse(JSON.stringify(state)));assert.deepEqual(r.core.behavior.snapshot(),state.state.behavior);r.migrate('pet');assert.equal(r.core.behavior.profile.caution,.9);assert.equal(r.core.behavior.socialEnabled,true);delete state.state.behavior;r.load(state);assert.equal(r.core.behavior.profile.caution,.5);assert.equal(r.core.behavior.socialEnabled,false);
});
test('V0.6: independent device can generate initiative without product runtime or graphics',()=>{
 const c=new CompanionCore();const done=new Set();let called=0;c.attach({describe:()=>({id:'new-device',environment:'independent',capabilities:['perception.inspect']}),observe:()=>({facts:{}}),goalFacts:id=>({inspected:done.has(id)}),authorize:()=>true,execute:(a,g)=>{called++;done.add(g.id);return {ok:true};},cancel:()=>{}});c.tick(1,{autonomy:true});assert.equal(called,1);assert.equal(c.goals[0].context,'new-device');assert.equal(c.goals[0].status,'complete');c.tick(2);assert.equal(called,1);
});
test('V0.6: behavior commands reject invalid values and display actual state',()=>{
 const r=rt();assert.throws(()=>r.command('personality curiosity -1'));assert.throws(()=>r.command('личность осторожность NaN'));assert.throws(()=>r.command('channel telepathy'));r.command('личность общительность 0.2');assert.match(r.command('поведение'),/sociability 0.2/);r.command('общение вкл');assert.match(r.command('behavior'),/check-ins on/);
});
test('V0.6: critical goal costs remain unchanged by preference; no movement generated with unknown battery on charging body',()=>{
 const b=new BehaviorModel();b.setChannel('notification');const actions=[{capability:'communication.speech',cost:1}];assert.equal(b.costs(actions,{priority:100,desired:{delivered:true}})[0].cost,1);assert.deepEqual(b.initiatives(1,{id:'x',environment:'x',capabilities:['mobility.explore','energy.dock']},{facts:{}},[],{}),[]);
});
