// Strict qualification: missing WASM is a failure, never a skip or mock success.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {loadRapierPropFactory} from '../src/rapier-props.mjs';
import {SimWorld} from '../src/simulation.mjs';
import {LocalHost} from '../src/local-host.mjs';
const factory=await loadRapierPropFactory();
test('WASM dynamic crate moves, settles, and respects world geometry',()=>{const w=new SimWorld();w.attachPropPhysics(factory());try{const body={x:-3,z:2};w.setBarrier(true,body);const x=w.crate.x;w.impulseCrate(3.5,0);for(let i=0;i<40;i++){w.advanceProps(.25,body);assert(w.clear(body));}assert(w.crate.x>x+.05);assert(Math.hypot(w.crate.vx,w.crate.vz)<.05);w.setBarrier(false,body);w.setBarrier(true,body);w.advanceProps(.25,body);assert(Math.hypot(w.crate.vx,w.crate.vz)<.05);}finally{w.detachPropPhysics();}});
test('WASM crate cannot cross body or room boundary',()=>{const w=new SimWorld();w.attachPropPhysics(factory());try{const body={x:1,z:.1};w.setBarrier(true,body);for(let j=0;j<8;j++){w.impulseCrate(4,0);for(let i=0;i<8;i++){w.advanceProps(.25,body);assert(w.clear(body));assert(w.crate.x<1);}}for(let j=0;j<12;j++){w.impulseCrate(0,4);w.advanceProps(1,body);assert(w.crate.z+w.crate.d/2<=3.4);}}finally{w.detachPropPhysics();}});
test('WASM backend in persistent local runtime, migration and restart',async()=>{const dir=mkdtempSync(join(tmpdir(),'one-rapier-'));let h;try{h=new LocalHost({directory:dir,paused:true,autonomy:false,propPhysicsFactory:factory});const id=h.runtime.core.identity.id;await h.control({op:'obstacle',value:true});const x=h.runtime.adapter.world.crate.x;h.runtime.adapter.world.impulseCrate(3.5,0);const start=performance.now();for(let i=0;i<160;i++)h.tick();console.log(JSON.stringify({platform:process.platform,arch:process.arch,node:process.version,ticks:160,wallMs:performance.now()-start,rssBytes:process.memoryUsage().rss}));assert(h.runtime.adapter.world.crate.x>x+.05);assert.equal(h.fault,null);await h.control({op:'body',body:'pet'});await h.control({op:'body',body:'mobile'});assert.equal(h.runtime.core.identity.id,id);assert(h.runtime.adapter.world.crate.x>x+.05);h.close();h=new LocalHost({directory:dir,paused:true,propPhysicsFactory:factory});assert.equal(h.runtime.core.identity.id,id);assert.equal(h.view().propPhysics,'external');assert(h.runtime.adapter.world.crate.x>x+.05);}finally{try{h?.close();}finally{rmSync(dir,{recursive:true,force:true});}}});
