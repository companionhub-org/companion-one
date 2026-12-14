// Independent local simulator host. No browser, no real devices. Logical time advances only while running.
import {parseArgs} from 'node:util';
import {FileStorage} from '../src/file-storage.mjs';
import {CheckpointJournal} from '../src/checkpoint.mjs';
import {ProductRuntime} from '../src/product.mjs';
import {Dialogue} from '../src/dialogue.mjs';
const {values}=parseArgs({options:{dir:{type:'string',default:'./one-state'},steps:{type:'string',default:'0'},command:{type:'string',multiple:true,default:[]},body:{type:'string'},run:{type:'boolean',default:false},'no-autonomy':{type:'boolean',default:false},help:{type:'boolean',default:false}},strict:true});
if(values.help){console.log('node tools/headless.mjs --dir ./one-state [--body mobile|desktop|pet] [--command "say hello"] [--steps 40 | --run] [--no-autonomy]\n--run advances simulation in real time while this process runs. Ctrl+C saves and exits.');process.exit(0);}
const steps=Number(values.steps);if(!Number.isSafeInteger(steps)||steps<0||steps>100000||values.run&&steps!==0)throw Error('Invalid step count or combination with --run');
if(values.body&&!['mobile','desktop','pet'].includes(values.body))throw Error('Unknown virtual body');
const storage=new FileStorage(values.dir),key='companion-one-development',journal=new CheckpointJournal(storage,key);let r,timer,closing=false;
function summary(){return {identity:r.core.identity,body:r.adapter.kind,time:r.core.time,energy:r.adapter.energy,goals:r.core.goals.map(({id,label,status,reason})=>({id,label,status,reason})),messages:r.adapter.messages.slice(-10),receipts:r.ledger.size};}
function save(){return journal.write(r);}
function shutdown(code=0){if(closing)return;closing=true;clearInterval(timer);try{if(r&&code===0)console.log(JSON.stringify({saved:save(),...summary()}));}catch(e){console.error('Checkpoint write failed:',e.message);code=1;}finally{storage.close();process.exitCode=code;}}
try{const saved=journal.restore();if(!saved&&storage.hasCheckpoints(key))throw Error('No valid checkpoint. Preserve the files and recover a backup before restarting.');r=saved?.runtime??new ProductRuntime({seed:false,visionMode:'rgbd',scanMatching:true});if(values['no-autonomy'])r.autonomy=false;if(values.body)r.migrate(values.body);for(const cmd of values.command)console.log(new Dialogue(r).respond(cmd));
 if(values.run){save();let ticks=0;process.on('SIGINT',()=>shutdown());process.on('SIGTERM',()=>shutdown());timer=setInterval(()=>{try{r.step();if(++ticks%20===0)save();}catch(e){console.error(e.message);shutdown(1);}},250);console.log('Running local simulator; Ctrl+C to save and stop.');}
 else{for(let i=0;i<steps;i++)r.step();shutdown();}
}catch(e){clearInterval(timer);storage.close();console.error(e.message);process.exitCode=1;}
