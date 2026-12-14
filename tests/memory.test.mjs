import test from 'node:test';
import assert from 'node:assert/strict';
import {CompanionCore} from '../src/core.mjs';
import {VirtualAdapter} from '../src/adapters.mjs';
import {ProductRuntime} from '../src/product.mjs';
import {ExperienceMemory} from '../src/memory.mjs';
const core=()=>{const c=new CompanionCore();c.attach(new VirtualAdapter('desktop'));return c;};
const product=()=>{const r=new ProductRuntime({seed:false});r.autonomy=false;return r;};
const copy=x=>JSON.parse(JSON.stringify(x));
test('semantic assertions normalize keys, deduplicate unchanged values and preserve revisions',()=>{
 const c=core();const a=c.rememberFact(' Preferred  Color ','blue');assert.equal(c.rememberFact('preferred color','blue'),a);const b=c.rememberFact('PREFERRED COLOR','green');assert.notEqual(b,a);assert.equal(c.fact('preferred color').value,'green');assert.equal(c.memory.find(m=>m.id===a).validity,'superseded');assert.equal(c.memory.length,2);assert.equal(c.fact('missing'),null);
});
test('superseded assertions never reactivate on migration or snapshot restore',()=>{
 const r=product();r.core.rememberFact('color','blue');r.core.rememberFact('color','green');r.migrate('desktop');assert.equal(r.core.fact('color').value,'green');assert.equal(r.core.memory[0].validity,'superseded');r.load(copy(r.save()));assert.equal(r.core.memory[0].validity,'superseded');assert.equal(r.core.fact('color').value,'green');
});
test('recall ranks whole Unicode tokens, excludes superseded facts by default and returns copies',()=>{
 const c=core();c.rememberFact('любимый цвет','синий');c.rememberFact('любимый цвет','зелёный');c.remember('Цветы в саду');const hits=c.recall('ЛЮБИМЫЙ ЦВЕТ');assert.equal(hits.length,1);assert.equal(hits[0].value,'зелёный');hits[0].value='mutation';assert.equal(c.fact('любимый цвет').value,'зелёный');assert.equal(c.recall('любимый цвет',{history:true}).length,2);assert.equal(c.recall('цветы').length,1);assert.deepEqual(c.recall('неизвестно'),[]);
});
test('recall never confuses environment records with portable knowledge or live perception',()=>{
 const c=core(),env=c.session.manifest.environment;c.remember('desk',{scope:'environment',context:env});c.remember('desk from another room',{scope:'environment',context:'other'});c.remember('desk preference');assert.equal(c.recall('desk').length,2);c.attach(new VirtualAdapter('desktop'));assert.equal(c.recall('desk').length,1);assert.equal(c.recall('desk',{history:true}).length,2);assert.equal(c.recall('desk',{history:true}).some(m=>m.context==='other'),false);
});
test('forget by ID never resurrects prior fact; forget by key removes all revisions',()=>{
 const c=core();c.rememberFact('color','blue');const current=c.rememberFact('color','green');assert.equal(c.forget(current),true);assert.equal(c.fact('color'),null);c.attach(new VirtualAdapter('desktop'));assert.equal(c.fact('color'),null);assert.equal(c.forgetFact('COLOR'),1);assert.equal(c.recall('color',{history:true}).length,0);assert.equal(c.forget(current),false);
});
test('semantic schema rejects duplicate active values, malformed assertions and invalid keys',()=>{
 const c=core();c.rememberFact('color','blue');c.rememberFact('color','green');const state=c.snapshot();state.memory[0].validity='valid';assert.throws(()=>CompanionCore.restore(state),/Conflicting/);state.memory[0].validity='superseded';state.memory[1].source='fabricated';assert.throws(()=>CompanionCore.restore(state),/Malformed/);assert.throws(()=>c.rememberFact(' ','x'));assert.throws(()=>c.rememberFact('x',' '));
});
test('experience records only verified terminal action outcomes and does not copy reminder text',()=>{
 const c=core();const id=c.addGoal({label:'Private reminder text',desired:{delivered:true},payload:{text:'private content'}});c.tick();const p=c.experience.procedures[0];assert.equal(p.successes,1);assert.equal(p.failures,0);assert(c.experience.episodes.some(e=>e.type==='goal.complete'&&e.goal===id));assert(!JSON.stringify(c.experience.snapshot()).includes('private'));assert(!JSON.stringify(c.experience.snapshot()).includes('Private'));
});
test('unverified success is recorded as failure, not procedural success',()=>{
 const c=core();c.session.adapter.execute=()=>({ok:true});c.addGoal({label:'test',desired:{delivered:true}});c.tick();assert.equal(c.experience.procedures[0].successes,0);assert.equal(c.experience.procedures[0].failures,1);
});
test('running intervals are not counted as multiple procedures',()=>{
 const r=product();r.addReminder('test');let running=false;for(let i=0;i<120;i++){const result=r.step();if(result?.status==='running'){running=true;assert(!r.core.experience.episodes.some(e=>e.outcome==='running'));}if(r.ledger.size)break;}assert(running);assert.equal(r.ledger.size,1);const actionEpisodes=r.core.experience.episodes.filter(e=>e.type==='action.result');assert.equal(r.core.experience.procedures.reduce((n,p)=>n+p.successes+p.failures,0),actionEpisodes.length);
});
test('experience survives embodiment changes but old context is not presented as current performance',()=>{
 const c=core();c.addGoal({label:'test',desired:{delivered:true}});c.tick();const d=CompanionCore.restore(c.snapshot());d.attach(new VirtualAdapter('mobile'));assert.equal(d.experience.procedures.length,1);assert.equal(d.experience.report(d.session.manifest)[0].currentContext,false);assert.equal(d.experience.procedures[0].successes,1);assert.equal(d.experience.episodes.at(-1).device,'mobile');
});
test('bounded episodic history is consolidated into counts; capacity loss is explicit',()=>{
 const e=new ExperienceMemory(),a=[{id:'test',capability:'test.cap'}],manifest={id:'body',environment:'room'};for(let i=0;i<300;i++)e.record(i,'action.result',{status:'succeeded',action:'test',goal:'g1'},manifest,a);assert.equal(e.episodes.length,256);assert.equal(e.droppedEpisodes,44);assert.equal(e.procedures[0].successes,300);for(let i=0;i<150;i++)e.record(300+i,'action.result',{status:'failed',action:'test',goal:'g1'},{id:`body${i}`,environment:'room'},a);assert.equal(e.procedures.length,128);assert.equal(e.droppedProcedures,23);assert.deepEqual(ExperienceMemory.restore(e.snapshot(),500).snapshot(),e.snapshot());
});
test('malformed experience snapshots are rejected before replacing runtime state',()=>{
 const r=product();const state=copy(r.save());state.state.experience.episodes[0].time=99;assert.throws(()=>r.load(state),/Invalid episode/);assert.equal(r.core.time,0);const c=core();c.addGoal({label:'test',desired:{delivered:true}});c.tick();const snap=c.snapshot();snap.experience.procedures[0].successes=-1;assert.throws(()=>CompanionCore.restore(snap),/Invalid procedure/);
});
test('legacy V0.4 snapshot without experience extension imports with empty experience',()=>{
 const c=core();c.remember('old note');const snapshot=c.snapshot();delete snapshot.experience;const d=CompanionCore.restore(snapshot);assert.equal(d.memory[0].content,'old note');assert.deepEqual(d.experience.episodes,[]);assert.deepEqual(d.experience.procedures,[]);
});
test('prospective memory is derived from unfinished goals and never duplicates tasks',()=>{
 const r=product();const id=r.addReminder('later',10);assert.equal(r.core.intentions()[0].availability,'scheduled');r.migrate('desktop');assert.equal(r.core.intentions()[0].id,id);assert.equal(r.core.intentions().length,1);r.core.cancelGoal(id);assert.equal(r.core.intentions().length,0);
});
test('memory commands integrate with user-facing product in Russian and English',()=>{
 const r=product();assert.match(r.command('запомни факт цвет = синий'),/Saved/);assert.match(r.command('remember fact цвет = зелёный'),/Saved/);assert.match(r.command('факт цвет'),/зелёный/);assert.doesNotMatch(r.command('вспомни цвет'),/синий/);assert.match(r.command('вспомни историю цвет'),/синий/);assert.match(r.command('забудь факт цвет'),/Deleted 2/);assert.match(r.command('факт цвет'),/No current/);r.addReminder('later',10);assert.match(r.command('намерения'),/scheduled/);r.command('очисти опыт');assert.equal(r.core.experience.episodes.length,0);assert.equal(r.core.goals.length,1);
});
