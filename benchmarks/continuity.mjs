// Reproducible synthetic workloads. No network, no physical action or external service.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {performance} from 'node:perf_hooks';import {gzipSync,gunzipSync} from 'node:zlib';
import {CompanionCore} from '../src/core.mjs';import {VirtualAdapter} from '../src/adapters.mjs';import {PortableCheckpointHost} from '../src/portable-checkpoint.mjs';import {readPortableBundle,writePortableBundle} from '../src/portable-bundle.mjs';
const opt=(k,d)=>process.argv.includes(k)?process.argv[process.argv.indexOf(k)+1]:d;
const base=opt('--baseline',null);if(!base)throw Error('Pass --baseline /path/to/original/companion-one (RC Cross-Platform)');
const {CompanionCore:Old}=await import(pathToFileURL(resolve(base,'src/core.mjs')));
const {PortableCheckpointHost:OldHost,decodePortableCheckpoint:oldDecode}=await import(pathToFileURL(resolve(base,'src/portable-checkpoint.mjs')));
import {stateFixture,envelope,history,continuation} from './continuity-fixtures.mjs';
const now=()=>performance.now(), bytes=x=>Buffer.byteLength(x), rss=()=>process.memoryUsage().rss/1048576;
const summary=xs=>{const s=[...xs].sort((a,b)=>a-b);return {n:s.length,median:s[Math.floor(s.length/2)],p95:s[Math.ceil(s.length*.95)-1],min:s[0],max:s.at(-1)};};
const timed=fn=>{const t=now(),v=fn();return {v,ms:now()-t};};
function coreChecks(c,state){assert.deepEqual(c.snapshot(),state);}
const scale=[];
for(const [facts,goals] of [[32,32],[256,256],[1500,2000]]){
 const state=stateFixture(facts,goals),raw=envelope(state),encoded=writePortableBundle(raw,{gzip:true});const d=mkdtempSync(join(tmpdir(),'one-scale-'));writeFileSync(join(d,'portable-agent-0.json'),raw);const rows=[];
 try{for(let rep=-2;rep<15;rep++){
  const old=()=>{const x=timed(()=>Old.restore(state));coreChecks(x.v,state);return x.ms;};const cur=()=>{const x=timed(()=>CompanionCore.restore(state));coreChecks(x.v,state);return x.ms;};
  const tick=C=>{const c=C.restore(state);c.attach(new VirtualAdapter('mobile'));return {c,ms:timed(()=>c.tick(1)).ms};};
  const host=async H=>{const t=now(),h=new H(d);await h.close();return now()-t;};
  let a,b,ta,tb,ha,hb;if(rep%2===0){a=old();b=cur();ta=tick(Old);tb=tick(CompanionCore);ha=await host(OldHost);hb=await host(PortableCheckpointHost);}else{b=cur();a=old();tb=tick(CompanionCore);ta=tick(Old);hb=await host(PortableCheckpointHost);ha=await host(OldHost);}assert.deepEqual(ta.c.snapshot(),tb.c.snapshot());
  const ex=timed(()=>writePortableBundle(raw,{gzip:true})),de=timed(()=>readPortableBundle(encoded)),plain=timed(()=>readPortableBundle(Buffer.from(raw)));assert.equal(de.v.raw,raw);assert.equal(plain.v.raw,raw);if(rep>=0)rows.push({oldRestoreMs:a,newRestoreMs:b,oldTickMs:ta.ms,newTickMs:tb.ms,oldHostOpenCloseMs:ha,newHostOpenCloseMs:hb,gzipExportMs:ex.ms,gzipDecodeValidateMs:de.ms,plainDecodeValidateMs:plain.ms,rssMiB:rss()});
 }}finally{rmSync(d,{recursive:true,force:true});}
 scale.push({facts,goals,rawBytes:bytes(raw),gzipBytes:encoded.length,rows,summary:Object.fromEntries(Object.keys(rows[0]).map(k=>[k,summary(rows.map(r=>r[k]))]))});
}
// Historical stage: a real Core and synchronous virtual adapter perform N inspections.
// Recorded receipts contain goal/action/result. Replay uses those receipts and recorded
// facts, not a live adapter or external effects; fresh reconstruction may re-inspect.
const mission=[];
for(const n of [16,128,512]){
 const source=history(CompanionCore,n),state=source.c.snapshot(),raw=envelope(state),gzip=writePortableBundle(raw,{gzip:true}),log=JSON.stringify({schema:1,id:'mission-agent',initialAssignment:'survey, report, inspect destination, report, recharge',events:source.events});const rows=[];
 const methods=['restart-reacquire','event-replay','gzip-event-replay','full-checkpoint','optimized-plain','gzip-checkpoint'];const zippedLog=gzipSync(log,{level:1});
 for(let rep=-1;rep<7;rep++)for(const mode of (rep%2===0?methods:[...methods].reverse())){
  const t=now();let restored,ids,repeated=0,replayTransitions=0,payloadBytes,retainedBeforeWork;
  if(mode==='restart-reacquire'){const briefing=JSON.stringify({id:'mission-agent',tasks:'same survey assignment',sites:n});payloadBytes=bytes(briefing);const h=history(Old,JSON.parse(briefing).sites);restored=h.c;ids=h.ids;repeated=h.recomputed;retainedBeforeWork=0;}
  else if(mode==='event-replay'||mode==='gzip-event-replay'){payloadBytes=mode==='event-replay'?bytes(log):zippedLog.length;const parsed=JSON.parse(mode==='event-replay'?log:gunzipSync(zippedLog,{maxOutputLength:2_000_000}).toString('utf8'));const h=history(Old,parsed.events.length,{records:parsed.events,mode:'replay'});restored=h.c;ids=h.ids;replayTransitions=h.recomputed;retainedBeforeWork=n;}
  else if(mode==='full-checkpoint'){payloadBytes=bytes(raw);restored=Old.restore(oldDecode(raw).state);ids=source.ids;retainedBeforeWork=n;}
  else {const data=mode==='optimized-plain'?Buffer.from(raw):gzip;payloadBytes=data.length;restored=CompanionCore.restore(readPortableBundle(data).body.state);ids=source.ids;retainedBeforeWork=n;}
  const recoveryMs=now()-t;assert.deepEqual(restored.snapshot(),state);const s=now(),result=continuation(restored,ids,n),continuationMs=now()-s;assert(result.missionCompleted);assert.equal(result.factsVerified,n);assert.equal(result.goalsComplete,n+4);if(rep>=0)rows.push({mode,recoveryMs,continuationMs,totalMs:recoveryMs+continuationMs,payloadBytes,repeatedExternalSimActions:repeated,replayedTransitions:replayTransitions,historicalFactsRecoveredWithoutReinspection:retainedBeforeWork,goalsRecoveredWithoutHistoricalActions:mode==='restart-reacquire'?0:state.goals.length,learningRecords:state.learning.records.length,episodesRetained:state.experience.episodes.length,episodesDropped:state.experience.droppedEpisodes,...result,rssMiB:rss()});
 }
 mission.push({historyInspections:n,rows,summary:methods.map(mode=>{const r=rows.filter(x=>x.mode===mode);return {mode,medianRecoveryMs:summary(r.map(x=>x.recoveryMs)).median,p95RecoveryMs:summary(r.map(x=>x.recoveryMs)).p95,medianTotalMs:summary(r.map(x=>x.totalMs)).median,payloadBytes:r[0].payloadBytes,repeatedExternalSimActions:r[0].repeatedExternalSimActions,replayedTransitions:r[0].replayedTransitions,factsVerified:r[0].factsVerified,goalsComplete:r[0].goalsComplete,allMissionsCompleted:r.every(x=>x.missionCompleted)};})});
}
const result={scope:'local deterministic synchronous adapter experiment; no intercomputer or physical robot transfer',node:process.version,platform:process.platform,arch:process.arch,method:'2 scale warmups, 15 paired timed trials; 1 mission warmup, 7 timed trials per method; alternating order; shared process RSS is not per-method peak; mission payloads prepared ahead of recovery; gzip export costs measured separately',scale,mission};const out=opt('--out','reports/continuity/benchmark.json');writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({scale:scale.map(({rows,...x})=>x),mission:mission.map(({rows,...x})=>x)},null,2));
