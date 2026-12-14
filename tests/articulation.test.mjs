import test from 'node:test';
import assert from 'node:assert/strict';
import {ArticulatedLegs, ARTICULATED_PROFILES, legForward, legInverse, validateBodyDescription} from '../src/articulation.mjs';
import {DynamicBody} from '../src/physics.mjs';
import {SimWorld} from '../src/simulation.mjs';
for(const kind of ['biped','quadruped']){
 test(`${kind}: inverse kinematics round trip`,()=>{const p=ARTICULATED_PROFILES[kind];const y=-p.height,z=.06,q=legInverse(p,y,z),f=legForward(p,q).foot;assert.ok(Math.hypot(f.y-y,f.z-z)<1e-8);});
 test(`${kind}: bounded joint states and contact during 10s`,()=>{const p=ARTICULATED_PROFILES[kind],a=new ArticulatedLegs(p);let max=0;for(let i=0;i<1200;i++){a.step(1/120,{phase:i*.05,speed:.8});const s=a.snapshot();max=Math.max(max,s.contacts);assert.ok(Number.isFinite(s.height)&&Number.isFinite(s.work));for(const l of s.legs)for(let j=0;j<2;j++){assert.ok(Math.abs(l.torque[j])<=p.torque);assert.ok(l.q[j]>=p.limits[j][0]&&l.q[j]<=p.limits[j][1]);}}assert.ok(max>0);assert.ok(a.work>0);});
 test(`${kind}: no commanded torque when disabled`,()=>{const a=new ArticulatedLegs(ARTICULATED_PROFILES[kind]);a.step(1/120,{speed:1,enabled:false});assert.ok(a.snapshot().legs.every(l=>l.torque.every(x=>x===0)));});
}
test('fixed body has no leg actuation',()=>{const a=new ArticulatedLegs(ARTICULATED_PROFILES.fixed);a.step(1/120);assert.equal(a.snapshot().legs.length,0);assert.equal(a.supported,true);});
test('custom body validation rejects malformed descriptions',()=>{const p=structuredClone(ARTICULATED_PROFILES.biped);p.inertia[0]=0;assert.throws(()=>validateBodyDescription(p));});
test('articulation is integrated into virtual body telemetry',()=>{const b=new DynamicBody(new SimWorld(),{model:'biped',position:{x:-2.8,z:1.628},speed:1.25});b.advance(.25);assert.equal(b.physics.articulation.legs.length,2);assert.ok(Number.isFinite(b.physics.articulation.normalForce));});
test('invalid timestep is rejected',()=>{const a=new ArticulatedLegs(ARTICULATED_PROFILES.biped);assert.throws(()=>a.step(.1));});
