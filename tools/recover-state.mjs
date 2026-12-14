// Offline maintenance only. Never automatically steal a writer lock.
import {parseArgs} from 'node:util';
import {resolve,join} from 'node:path';
import {lstatSync,readFileSync,renameSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {CheckpointJournal} from '../src/checkpoint.mjs';
import {decodePortableCheckpoint} from '../src/portable-checkpoint.mjs';
const {values}=parseArgs({options:{dir:{type:'string',default:'./one-state'},'recover-lock':{type:'boolean',default:false},portable:{type:'boolean',default:false},help:{type:'boolean',default:false}},strict:true});
if(values.help){console.log('npm run recover -- --dir ./one-state [--recover-lock] [--portable]\nInspect checkpoint validity and writer lock. To recover, first stop all Companion processes and prevent concurrent starts. Never use on shared/network storage.');process.exit(0);}
const dir=resolve(values.dir),lock=join(dir,'.one-writer.lock'),key='companion-one-development';
function readLock(){try{const st=lstatSync(lock);if(!st.isFile()||st.size>128)throw Error('Unexpected lock type or size');return {text:readFileSync(lock,'utf8'),ino:st.ino,dev:st.dev};}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function owner(l){if(!l)return {status:'absent'};if(!/^[1-9]\d*$/.test(l.text)||!Number.isSafeInteger(Number(l.text))||Number(l.text)>2147483647)return {status:'unknown'};const pid=Number(l.text);try{process.kill(pid,0);return {status:'live',pid};}catch(e){return {status:e.code==='ESRCH'?'dead':'unknown',pid};}}
try{
 const first=readLock(),state=owner(first);
 const storage={getItem(k){try{const p=join(dir,k.replace(':','-')+'.json'),st=lstatSync(p);if(!st.isFile()||st.size>8_000_000)return null;return readFileSync(p,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw e;}}};
 let restored, dirty=null;
 if(values.portable){try{const p=decodePortableCheckpoint(storage.getItem('portable-agent:0'));restored={generation:p.generation,runtime:{core:{identity:p.state.identity}}};dirty=p.dirty;}catch{restored=null;}}else restored=new CheckpointJournal(storage,key).restore();
 const report={directory:dir,lock:state,validCheckpoint:!!restored,generation:restored?.generation??null,identity:restored?.runtime.core.identity.id??null,...(values.portable?{dirty}:{}),recovered:false};
 if(values['recover-lock']){
  if(state.status!=='dead')throw Error('Refusing recovery: lock owner is not provably absent. Stop all processes or inspect manually.');
  if(!restored)throw Error('Refusing recovery: no valid checkpoint. Preserve existing files and inspect backups.');
  const now=readLock();if(!now||now.text!==first.text||now.ino!==first.ino||now.dev!==first.dev||owner(now).status!=='dead')throw Error('Lock changed; aborting recovery');
  const backup=join(dir,`.one-writer.recovered-${randomUUID()}.lock`);renameSync(lock,backup);report.recovered=true;report.archivedLock=backup;
 }
 console.log(JSON.stringify(report,null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
