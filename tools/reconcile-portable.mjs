// Offline operator tool. It does not verify the device receipt or steal writer locks.
import {readFileSync,statSync} from 'node:fs';import {PortableCheckpointHost} from '../src/portable-checkpoint.mjs';
const [dir,file,confirm,...rest]=process.argv.slice(2);
if(!dir||!file||confirm!=='--confirm-all-effects-verified'||rest.length)throw Error('Usage: npm run reconcile:portable -- DIR resolution.json --confirm-all-effects-verified');
if(statSync(file).size>100_000)throw Error('Resolution file too large');
const resolution=JSON.parse(readFileSync(file,'utf8'));let h;
try{h=new PortableCheckpointHost(dir,{resolution});console.log(JSON.stringify({result:'reconciled',identity:h.core.identity.id,generation:h.record.generation,dirty:h.record.dirty,completedGoals:resolution.completed.map(x=>x.goalId)},null,2));}finally{await h?.close();}
