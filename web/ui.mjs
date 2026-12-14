import {LanguageSession} from '../src/language-provider.mjs';
import {Dialogue} from '../src/dialogue.mjs';
import {CheckpointJournal,captureCheckpoint,restoreCheckpoint} from '../src/checkpoint.mjs';
import {validateManifest} from '../src/protocol.mjs';
import {memoryKind} from '../src/memory.mjs';
import {ProductRuntime} from '../src/product.mjs';
import {World3D} from './world3d.mjs';
const $=id=>document.getElementById(id);let r=new ProductRuntime({visionMode:'rgbd',scanMatching:true});let journal=null;try{journal=new CheckpointJournal(window.localStorage);}catch{}let lastReply='';let timer=null;let world=null;
try{world=new World3D($('world'));}catch(e){$('worlderror').hidden=false;$('worlderror').textContent=e.message;$('world').hidden=true;}
$('inspector').onclick=()=>{const open=$('layout').classList.toggle('inspect');$('inspector').textContent=open?'Hide engineering inspector':'Open engineering inspector';$('inspector').setAttribute('aria-expanded',String(open));};
$('follow').onclick=()=>{if(world){world.setFollow(!world.follow);$('follow').classList.toggle('active',world.follow);}};$('camera').onclick=()=>{world?.resetCamera();$('follow').classList.remove('active');};
const simulatorManifest=a=>validateManifest({protocol:3,id:a.kind,environment:a.describe().environment,session:'browser-preview',capabilities:a.describe().capabilities,permissions:a.describe().capabilities.filter(c=>!a.denied.has(c))});
const el=(tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;return x;};
function status(text){lastReply=String(text);$('feedback').textContent=text;$('userfeedback').textContent=text;}
function stop(){if(timer!==null)clearInterval(timer);timer=null;$('run').textContent='Auto run';}
function renderBelief(a){const snap=a.belief.snapshot(),canvas=$('beliefmap'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,scale=35,px=x=>w/2+x*scale,pz=z=>h/2+z*scale;ctx.fillStyle='#0c131d';ctx.fillRect(0,0,w,h);for(const c of snap.cells){if(c.state==='unknown')continue;ctx.fillStyle=c.state==='occupied'?'#e1a76a':c.state==='free'?'#365c70':'#3b3d49';ctx.fillRect(px(c.x-snap.cell/2),pz(c.z-snap.cell/2),snap.cell*scale-1,snap.cell*scale-1);}if(snap.pose){ctx.fillStyle='#8ee2cf';ctx.beginPath();ctx.arc(px(snap.pose.x),pz(snap.pose.z),5,0,Math.PI*2);ctx.fill();}for(const e of snap.entities){ctx.fillStyle=e.status==='visible'?'#f4f7fd':e.status==='contradicted'?'#d47a78':'#90a0b0';ctx.beginPath();ctx.arc(px(e.position.x),pz(e.position.z),4,0,Math.PI*2);ctx.fill();ctx.font='11px system-ui';ctx.fillText(e.id,px(e.position.x)+6,pz(e.position.z)-5);}
 if(snap.pose&&a.body.route.length){ctx.strokeStyle='#8ee2cf';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(px(snap.pose.x),pz(snap.pose.z));for(const p of a.navigationBody.route)ctx.lineTo(px(p.x),pz(p.z));ctx.stroke();ctx.lineWidth=1;}
 $('mapstats').textContent=`${snap.cells.filter(c=>c.state==='free').length} free cells · ${snap.cells.filter(c=>c.state==='occupied').length} occupied cells · ${snap.entities.filter(e=>e.status==='visible').length} visible entities · navigation: ${a.navigator.mode} · ${a.navigator.plans} plans · localization ${a.localizer.snapshot().usable?'tracking':'uncertain'} · σ ${a.localizer.snapshot().positionSigma.toFixed(3)} m · scan atlas ${a.atlas.frames.length} / ${a.atlas.corrections} corrections · ${a.atlas.status}`;$('entities').replaceChildren(...snap.entities.map(e=>el('div',`${e.id} · ${e.status} · last seen ${e.lastSeen.toFixed(2)}s`,'muted')));}
function renderRobotCamera(a){const canvas=$('robotcamera'),ctx=canvas.getContext('2d'),f=a.camera.frame;$('visionmode').value=a.visionMode;$('scancorrection').checked=a.scanMatching;
 if(!f){$('visualtracks').replaceChildren();ctx.fillStyle='#0c131d';ctx.fillRect(0,0,canvas.width,canvas.height);$('visionstats').textContent=a.visionMode==='reference'?'Reference semantic sensor active (no pixels).':'Camera disabled or no frame.';return;}
 if(canvas.width!==f.width||canvas.height!==f.height){canvas.width=f.width;canvas.height=f.height;}const img=ctx.createImageData(f.width,f.height),depthView=$('depthview').checked;for(let i=0;i<f.depth.length;i++){const v=Number.isFinite(f.depth[i])?Math.round(255*(1-f.depth[i]/f.maxRange)):0;for(let k=0;k<3;k++)img.data[i*4+k]=depthView?v:f.rgb[i*3+k];img.data[i*4+3]=255;}ctx.putImageData(img,0,0);
 $('visionstats').textContent=`${f.width} × ${f.height} · ${depthView?'metric depth':'RGB panorama'} · ${a.visualFrame?.entities.map(x=>x.id+' ('+x.pixels+' px)').join(', ')||'no detections'}`;
 $('visualtracks').replaceChildren(...a.tracks.snapshot().map(t=>el('div',`${t.id} · ${t.status} · estimated speed ${Math.hypot(t.velocity.x,t.velocity.z).toFixed(2)} m/s`,'muted')));}
function render(){const c=r.core,a=r.adapter,s=c.session;
 const manifest=simulatorManifest(a);$('protocolstatus').textContent=`Validated descriptor · ${manifest.permissions.length}/${manifest.capabilities.length} permitted capabilities · local simulator`;
 $('env').textContent=a.profile.environment+' · '+r.dormant.size+' saved inactive room(s)';$('time').textContent=c.time.toFixed(2);$('identity').textContent=c.identity.id;$('battery').textContent=a.energy+'%';
 world?.sync(a);$('worldstatus').textContent=s.last?(s.last.status==='running'?s.last.action.toUpperCase()+' / RUNNING':s.last.ok?s.last.action.toUpperCase():s.last.action.toUpperCase()+' / '+s.last.reason):'AWAITING NEXT GOAL';$('present').checked=a.present;$('barrier').checked=a.obstacle;$('autonomy').checked=r.autonomy;$('ack').hidden=a.active?.action!=='signal'||!!a.active.ack;$('sensor').textContent=a.observe().telemetry.visibleUser?'User detected':'User not detected';
 for(const b of $('bodies').querySelectorAll('button'))b.classList.toggle('active',b.dataset.body===a.kind);
 $('plan').textContent=s.last?`${s.last.plan.join(' → ')} | ${s.last.action}: ${s.last.status==='running'?'running':s.last.ok?'verified':s.last.reason}`:'No current action · awaiting observation';
 const cog=s.cognition.snapshot(),b=c.behavior.view(a.energy);
 $('behaviorstate').textContent=`Curiosity ${b.profile.curiosity} · sociability ${b.profile.sociability} · caution ${b.profile.caution} · channel ${b.communication} · check-ins ${b.socialEnabled?'on':'off'} · ${b.mode} · valence ${b.affect.valence.toFixed(2)} · frustration ${b.affect.frustration.toFixed(2)} · recharge below ${b.rechargeThreshold}%`;
 $('speechfault').checked=a.speechFault;
 const phys=a.body.physics,imu=a.observe().telemetry.imu;
 $('physicsstate').textContent=`${phys.model} · ${phys.mass} kg · ${phys.speed.toFixed(2)} m/s · acceleration ${phys.acceleration.toFixed(2)} m/s² · pitch ${(phys.pitch*180/Math.PI).toFixed(1)}° · roll ${(phys.roll*180/Math.PI).toFixed(1)}° · collisions ${phys.contacts} · foot contacts ${phys.articulation.contacts} · support ${phys.articulation.normalForce.toFixed(1)} N · joint work ${phys.articulation.work.toFixed(1)} J · ${phys.fallen?'UNSTABLE — reset required':phys.actuatorFault?'ACTUATOR FAULT':'ready'}`;
 $('imustate').textContent=`IMU (sim.) · specific force x/y/z ${Object.values(imu.acceleration).map(v=>v.toFixed(2)).join(' / ')} m/s² · yaw rate ${imu.angularVelocity.y.toFixed(2)} rad/s`;
 $('sensornoise').checked=a.sensorNoise;$('motorfault').checked=a.body.actuatorFault;$('motorfault').disabled=phys.model==='fixed';$('pushcrate').disabled=!a.obstacle;$('perturb').disabled=phys.model==='fixed'||phys.fallen;$('rightbody').disabled=!phys.fallen;

 $('learningstate').textContent=`Learning ${c.learning.enabled?'on':'off'} · ${c.learning.records.length} contextual records · transfer ${c.learning.transfer?'on':'off'} · cross-body ${c.learning.crossBody?'on':'off'} · habits ${c.habits.enabled?'on':'off'}`;
 $('learningrows').replaceChildren(...c.learning.report(s.manifest,c.actions,c.time).filter(p=>p.known).map(p=>el('div',`${p.action} · evidence ${p.evidence.toFixed(1)} · potential cost ×${p.multiplier.toFixed(2)} · ${p.source}`,'muted')));
 $('focus').textContent=cog.focus?`${cog.focus.label} · rank ${cog.focus.rank.score.toFixed(1)} · predicted cost ${cog.focus.cost}`:'No feasible goal selected';
 $('alternatives').replaceChildren(...cog.options.slice(0,8).map(o=>el('div',`${o.label} · ${o.status} · ${o.rank.score.toFixed(1)}${o.reason?' · '+o.reason:''}`,'muted')));
 $('working').replaceChildren(el('div',`Self: ${cog.self?.device??'unobserved'} · ${cog.self?.capabilities.length??0} capabilities · observed: ${(cog.working?.observedEntities??[]).join(', ')||'none'}`,'muted'),...cog.events.slice(-5).reverse().map(e=>el('div',`${e.time}s · ${e.type} · ${JSON.stringify(e)}`,'muted')));
 $('reflection').replaceChildren(...cog.reflections.slice(-5).reverse().map(e=>el('div',`${e.action} · ${e.status}${e.reason?' · '+e.reason:''}${e.retryAt!==null?' · retry after '+e.retryAt+'s':''}`,'muted')));
 renderBelief(a);renderRobotCamera(a);$('facts').replaceChildren(...Object.entries(a.observe().facts).map(([k,v])=>el('span',`${k}: ${v}`,'chip')));
 $('capabilities').replaceChildren(...a.profile.capabilities.map(cap=>{let b=el('button',cap,'chip'+(a.disabled.has(cap)?'':' active'));b.setAttribute('aria-pressed',String(!a.disabled.has(cap)));b.onclick=()=>{a.disabled.has(cap)?a.disabled.delete(cap):a.disabled.add(cap);render();};return b;}));
 $('goals').replaceChildren(...c.goals.map(g=>{let box=el('div','','item'),row=el('div','','row');row.append(el('strong',g.label),el('span',g.status,'status '+g.status));if(['pending','blocked'].includes(g.status)){const cancel=el('button','Cancel');cancel.onclick=()=>{c.cancelGoal(g.id);render();};row.append(cancel);}box.append(row,el('small',`${g.id} · priority ${g.priority} · ${g.scope}${g.notBefore?' · after t='+g.notBefore:''}${g.reason?' · '+g.reason:''}${g.requires?.length?' · after '+g.requires.join(', '):''}${g.when?' · if '+g.when.goal+' '+g.when.outcome:''}${g.deadline!==null?' · deadline t='+g.deadline:''}`));return box;}));
 $('memory').replaceChildren(...c.memory.map(m=>{let box=el('div','','item'),row=el('div','','row'),del=el('button','Delete');del.onclick=()=>{c.forget(m.id);render();};row.append(el('span',m.id+' · '+memoryKind(m)+' · '+m.scope+' · '+m.validity,'status '+m.validity),del);box.append(el('div',m.content),row);return box;}));
 const exp=c.experience;
 $('memorystats').textContent=`${c.memory.length} records · ${exp.episodes.length} recent episodes (${exp.droppedEpisodes} aged out) · ${exp.procedures.length} procedure summaries`;
 $('episodes').replaceChildren(...exp.episodes.slice(-8).reverse().map(e=>el('div',`${e.time.toFixed(2)}s · ${e.device} · ${e.type} ${e.action??e.goal??''} ${e.outcome??''}`,'muted')));
 $('procedures').replaceChildren(...exp.report(s.manifest).slice(0,12).map(p=>el('div',`${p.action} · ${p.device}/${p.environment} · ${p.successes} verified / ${p.failures} failed · ${p.currentContext?'current context':'historical context'}`,'muted')));
 $('intentions').replaceChildren(...c.intentions().slice(0,12).map(g=>el('div',`${g.id} · ${g.label} · ${g.availability} · t ≥ ${g.notBefore}`,'muted')));
 const lines=[...r.history,...c.trace].slice(-35).reverse().map(t=>{let line=el('div','');let {time,type,...detail}=t;line.append(el('b',`t${time} · ${type} `),document.createTextNode(JSON.stringify(detail)));return line;});$('trace').replaceChildren(...lines);
 const msg=a.messages.at(-1)??[...r.ledger.values()].at(-1);$('message').hidden=!msg;$('message').textContent=msg?`${msg.channel.toUpperCase()} · ${msg.text} · ${msg.receipt}`:'';
}
function step(){try{r.step();render();}catch(e){stop();status(e.message);}}
$('step').onclick=step;$('run').onclick=()=>{if(timer!==null)stop();else{timer=setInterval(step,250);$('run').textContent='Pause';}};
$('reset').onclick=()=>{if(!confirm('Reset the local companion and its saved checkpoints? Export first if needed.'))return;stop();r=new ProductRuntime({visionMode:'rgbd',scanMatching:true});try{journal?.clear();for(const k of ['v8','v7','v6','v5','v4','v3','v2'])localStorage.removeItem('companion-one-'+k+'-auto');}catch{}status('Scenario reset.');render();autosave();};
$('bodies').onclick=e=>{const k=e.target.dataset.body;if(k&&k!==r.adapter.kind){stop();try{r.migrate(k);status(`State migrated to ${k}; previous room frozen.`);render();$('run').click();}catch(e){status(e.message);}}};
$('present').onchange=e=>{r.adapter.setPresence(e.target.checked);render();};$('barrier').onchange=e=>{r.adapter.obstacle=e.target.checked;if(r.adapter.obstacle!==e.target.checked)status('Cannot place obstacle on robot.');render();};
$('goalform').onsubmit=e=>{e.preventDefault();const text=$('goaltext').value.trim();if(!text)return;r.core.addGoal({label:text,desired:{delivered:true},payload:{text}});$('goaltext').value='';render();};
$('charge').onclick=()=>{r.core.addGoal({label:'Charge current body',desired:{charged:true},priority:95,scope:'device',context:r.adapter.kind});render();};
$('memoryform').onsubmit=e=>{e.preventDefault();const text=$('memorytext').value.trim();if(!text)return;r.core.remember(text);$('memorytext').value='';render();};
$('manifestexport').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(simulatorManifest(r.adapter),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='one-device-manifest.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('save').onclick=()=>{try{if(!journal)throw Error('Storage unavailable');journal.write(r);status('Local checkpoint saved.');}catch(e){status('Local storage unavailable: '+e.message);}};
$('load').onclick=()=>{try{stop();const restored=journal?.restore();if(!restored)throw Error('No valid local checkpoint');r=restored.runtime;render();status('Checkpoint restored; active plans will be rebuilt.');}catch(e){status(e.message);}};
$('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(r.save(),null,2)],{type:'application/json'}));let a=document.createElement('a');a.href=url;a.download='companion-one-state.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Snapshot exported.');};
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{try{stop();let f=e.target.files[0];if(!f)return;if(f.size>2e6)throw Error('Snapshot exceeds 2 MB');r.load(JSON.parse(await f.text()));render();status('Snapshot imported.');}catch(e){status(e.message);}finally{e.target.value='';}};
// Full local backup is intentionally separate from portable identity export.
$('exportcheckpoint').onclick=()=>{try{const record=captureCheckpoint(r);restoreCheckpoint(record);const text=JSON.stringify(record);const blob=new Blob([text],{type:'application/json'});if(blob.size>8e6)throw Error('Checkpoint exceeds 8 MB');const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='companion-one-full-checkpoint.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Full local checkpoint exported (private, unencrypted data).');}catch(e){status(e.message);}};
$('importcheckpoint').onclick=()=>$('checkpointfile').click();$('checkpointfile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>8e6)throw Error('Checkpoint exceeds 8 MB');const record=JSON.parse(await file.text());const candidate=restoreCheckpoint(record);if(!confirm('Restore the full local checkpoint, replacing current local state? Only import a trusted backup.'))return;stop();clearModel();r=candidate;render();autosave();status('Full checkpoint restored; simulation paused, plans will be rebuilt.');}catch(e){status('Checkpoint not restored: '+e.message);}finally{e.target.value='';}};
$('clearexperience').onclick=()=>{if(confirm('Delete all recorded episodes, procedure statistics and learned cost evidence? Goals and memory records will remain.')){r.core.clearExperience();render();status('Experience cleared.');}};
render();

$('relocalize').onclick=()=>{r.adapter.resetLocalization();status('Laboratory registration: known simulator pose, old map discarded. Not autonomous relocalization.');render();};
$('visionmode').onchange=e=>{r.adapter.setVisionMode(e.target.value);render();};$('depthview').onchange=()=>renderRobotCamera(r.adapter);
$('sensornoise').onchange=e=>{r.adapter.sensorNoise=e.target.checked;render();};
$('motorfault').onchange=e=>{r.adapter.body.actuatorFault=e.target.checked;if(e.target.checked)r.adapter.body.cancel();render();};
$('pushcrate').onclick=()=>{if(r.adapter.world.impulseCrate(3.5,0))status('External impulse applied to crate. Run or step to see movement.');render();};
$('perturb').onclick=()=>{r.adapter.body.disturb(9,2);status('External angular disturbance applied. Run or step to simulate.');render();};
$('rightbody').onclick=()=>{if(r.adapter.body.rightBody())status('Body manually righted.');render();};
$('speechfault').onchange=e=>{r.adapter.speechFault=e.target.checked;render();};
 $('autonomy').onchange=e=>{r.autonomy=e.target.checked;render();};
$('ack').onclick=()=>{r.adapter.acknowledge();render();};
const modelSession=new LanguageSession(()=>r,async request=>{const response=await fetch('/api/interpret',{method:'POST',headers:{'Content-Type':'application/json','X-One-Request':'interpret'},body:JSON.stringify(request),signal:AbortSignal.timeout(35000)});const data=await response.json();if(!response.ok)throw Error(data.error??'Model unavailable');return data;});
const modelAvailable=location.protocol==='http:'&&location.hostname==='127.0.0.1';
$('modelinterpret').disabled=!modelAvailable;if(!modelAvailable)$('modelstatus').textContent='Optional language model requires the local Node host. Built-in commands work in standalone HTML.';
let modelTicket=0;
function clearModel(){modelTicket++;modelSession.discard();$('modelproposal').hidden=true;$('modelinterpret').disabled=!modelAvailable;}
$('modelinterpret').onclick=async()=>{clearModel();const ticket=modelTicket;$('modelinterpret').disabled=true;try{status('Interpreting with configured local model…');const result=await modelSession.interpret($('command').value);if(ticket!==modelTicket)return;if(result.kind==='plan'){$('modelpreview').textContent=result.preview;$('modelproposal').hidden=false;status('Proposed goals only. Nothing has been scheduled.');}else status((result.kind==='recall'?'Local memory: ':'Model response (unverified): ')+result.text);}catch(e){if(ticket===modelTicket)status(e.message);}finally{if(ticket===modelTicket)$('modelinterpret').disabled=!modelAvailable;}};
$('modelconfirm').onclick=()=>{try{const ids=modelSession.confirm();status('Confirmed goals: '+ids.join(' → '));$('command').value='';render();}catch(e){status(e.message);}finally{clearModel();}};
$('modeldiscard').onclick=()=>{clearModel();status('Proposal discarded.');};
$('command').addEventListener('input',clearModel);
$('commandform').onsubmit=e=>{e.preventDefault();clearModel();try{status(new Dialogue(r).respond($('command').value));$('command').value='';render();}catch(e){status(e.message);}};
$('moveuser').onclick=()=>{const w=r.adapter.world;const choices=[{x:3,z:-.148},{x:2.6,z:2.4},{x:-2.2,z:2.4},{x:.4,z:-1.1}];const next=choices[(choices.findIndex(p=>Math.hypot(p.x-w.user.x,p.z-w.user.z)<.1)+1)%choices.length];if(w.setUser(next))status('User moved.');render();};
// Voice is a UI adapter only. Dictation requires user action and never dispatches a goal.
const SpeechInput=window.SpeechRecognition??window.webkitSpeechRecognition;
$('voiceinput').disabled=!SpeechInput;
$('readreply').disabled=!(window.speechSynthesis&&window.SpeechSynthesisUtterance);
let recognition=null;
$('voiceinput').onclick=()=>{
 if(!SpeechInput)return;if(recognition){recognition.stop();return;}
 if(!confirm('Browser speech recognition may send audio to its provider. Start dictation?'))return;
 try{const rec=new SpeechInput();recognition=rec;rec.lang=$('voicelang').value;rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
 rec.onresult=e=>{clearModel();$('command').value=String(e.results[0][0].transcript).slice(0,300);$('command').focus();$('voicestatus').textContent='Review the transcription, then press Send.';};
 rec.onerror=e=>{$('voicestatus').textContent='Dictation error: '+e.error;};rec.onend=()=>{recognition=null;$('voiceinput').textContent='Dictate';};rec.start();$('voiceinput').textContent='Stop dictation';}
 catch(e){recognition=null;$('voicestatus').textContent='Dictation unavailable: '+e.message;}
};
$('readreply').onclick=()=>{try{if(!lastReply)return;window.speechSynthesis.cancel();const speech=new SpeechSynthesisUtterance(lastReply);speech.lang=/[а-яё]/iu.test(lastReply)?'ru-RU':'en-US';speech.onerror=e=>{$('voicestatus').textContent='Voice output error: '+e.error;};window.speechSynthesis.speak(speech);}catch(e){$('voicestatus').textContent=e.message;}};
if(!SpeechInput)$('voicestatus').textContent='Dictation unavailable in this browser. Text commands remain available.';
// Prefer validated local recovery, fall back to a previous portable snapshot only once.
try{const saved=journal?.restore();if(saved){r=saved.runtime;render();status('Previous checkpoint restored.');}else if(journal){for(const key of ['v8','v7','v6','v5','v4','v3','v2']){const raw=localStorage.getItem('companion-one-'+key+'-auto');if(raw){try{r.load(JSON.parse(raw));render();status('Previous portable companion restored.');break;}catch{}}}}}catch(e){status('Auto-restore unavailable: '+e.message);}
function autosave(){try{if(!journal)throw Error('Unavailable');journal.write(r);$('storage').textContent='Local checkpoint saved';}catch(e){$('storage').textContent='Auto-save unavailable; export full checkpoint in inspector.';}}
setInterval(autosave,5000);window.addEventListener('pagehide',autosave);
$('run').click();

$('scancorrection').onchange=e=>{r.adapter.scanMatching=e.target.checked;render();};
$('testdrift').onclick=()=>{const a=r.adapter;a.body.cancel();a.localizer.pose={x:a.localizer.pose.x+.18,z:a.localizer.pose.z-.12};a.localizer.heading=Math.atan2(Math.sin(a.localizer.heading+.09),Math.cos(a.localizer.heading+.09));a.localizer.valid=false;a.sensors.key=null;render();status('Injected odometry drift (lab only). Scan recovery requires a distinctive saved scan.');};
