// Presentation only: no ProductRuntime, no localStorage, no simulation ticks in browser.
const liveEl=id=>document.getElementById(id);
let liveWorld,liveState=null,liveToken=null,liveBusy=false,liveOnline=false,livePollSequence=0;
try{liveWorld=new World3D(liveEl('world'));}catch(e){liveEl('rendererror').textContent=e.message;}
const liveText=(id,text)=>{liveEl(id).textContent=String(text??'');};
function liveControls(){for(const x of document.querySelectorAll('[data-control]'))x.disabled=!liveOnline||liveBusy||!!liveState?.fault;liveEl('model').disabled=!liveOnline||liveBusy||!liveState?.model||!!liveState?.fault;liveEl('step').disabled=!liveOnline||liveBusy||!!liveState?.running||!!liveState?.fault;liveEl('confirm').disabled=!liveOnline||liveBusy||!liveToken||!!liveState?.fault;liveEl('discard').disabled=!liveOnline||liveBusy||!liveToken||!!liveState?.fault;}
function liveClear(){liveToken=null;liveEl('proposal').hidden=true;liveControls();}
function liveDraw(s){livePlayReceipts(s);liveState=s;liveText('contextstatus',`${s.conversationTurns??0}/4 temporary model turns`);const a=s.scene;liveWorld?.sync({...a,body:{...a.body,articulation:{p:a.body.articulation.p,snapshot:()=>a.body.articulation.data}}});liveText('connection',s.fault?'Stopped: '+s.fault:s.running?'Local process running':'Local process paused');liveText('identity',s.identity);liveText('time',s.time.toFixed(2));liveText('battery',s.energy+'%');liveText('worldstatus',s.last?`${s.last.action} / ${s.last.status??''}`:'Awaiting task');liveEl('run').textContent=s.running?'Pause':'Run';liveEl('autonomy').checked=s.autonomy;liveEl('present').checked=a.present;liveEl('barrier').checked=a.obstacle;liveEl('ack').hidden=!s.ack;for(const b of document.querySelectorAll('[data-body]'))b.classList.toggle('active',b.dataset.body===a.kind);liveText('modelstatus',s.model?'Local model configured; proposals require confirmation.':'No model configured. Built-in commands remain available.');liveText('storage','Disk checkpoint generation '+s.generation);
 const m=s.signal??s.messages.at(-1);liveEl('message').hidden=!m;liveText('message',m?`${m.channel}: ${m.text} (${m.receipt})`:'');const rows=s.goals.map(g=>{const div=document.createElement('div');div.className='item';div.textContent=`${g.id} · ${g.label} · ${g.status}${g.reason?' · '+g.reason:''}`;if(['pending','blocked'].includes(g.status)){const b=document.createElement('button');b.textContent='Cancel';b.disabled=liveBusy||!!s.fault;b.onclick=()=>liveSend({op:'cancel',id:g.id});div.append(' ',b);}return div;});liveEl('goals').replaceChildren(...rows);liveControls();}
async function livePoll(){const seq=++livePollSequence;try{const response=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(3000)});if(!response.ok)throw Error('Host unavailable');const s=await response.json();if(seq!==livePollSequence)return;liveOnline=true;liveDraw(s);}catch{if(seq!==livePollSequence)return;liveOnline=false;voicePrevious=null;window.speechSynthesis?.cancel();liveClear();liveText('connection','Disconnected — showing last received state');liveControls();}}
async function liveSend(data){if(liveBusy||!liveOnline)return;liveBusy=true;liveControls();try{const headers={'Content-Type':'application/json','X-One-Request':'control'};const durable=['command','body','autonomy','presence','obstacle','cancel','confirm'].includes(data.op)&&typeof globalThis.crypto?.randomUUID==='function';if(durable)headers['X-One-Request-Id']=crypto.randomUUID();const send=()=>fetch('/api/control',{method:'POST',headers,body:JSON.stringify(data),signal:AbortSignal.timeout(40000)});let response,result;try{response=await send();result=await response.json();}catch(e){if(!durable)throw e;response=await send();result=await response.json();}if(!response.ok)throw Error(result.error??'Request failed');liveClear();if(result.kind==='plan'){liveToken=result.token;liveText('preview',result.preview);liveEl('proposal').hidden=false;}liveText('reply',result.text??(result.kind==='accepted'?'Accepted: '+result.ids.join(' → '):result.kind==='plan'?'Review proposal. No goals added.':result.kind));if(['interpret','conversation'].includes(data.op)&&['reply','clarify'].includes(result.kind)&&liveEl('speakoutput').checked)liveSpeakText(result.text);await livePoll();}catch(e){liveClear();liveText('reply',e.message+' — check state before repeating a request.');}finally{liveBusy=false;liveControls();}}
liveEl('commandform').onsubmit=e=>{e.preventDefault();const text=liveEl('command').value.trim();if(text)liveSend({op:'command',text});};liveEl('model').onclick=()=>{const text=liveEl('command').value.trim();if(text)liveSend({op:liveEl('contextual').checked?'conversation':'interpret',text});};liveEl('clearcontext').onclick=()=>liveSend({op:'clear_conversation'});liveEl('confirm').onclick=()=>liveSend({op:'confirm',token:liveToken});liveEl('discard').onclick=()=>liveSend({op:'discard',token:liveToken});
liveEl('run').onclick=()=>liveSend({op:liveState?.running?'pause':'run'});liveEl('step').onclick=()=>liveSend({op:'step'});liveEl('save').onclick=()=>liveSend({op:'save'});liveEl('ack').onclick=()=>liveSend({op:'ack'});for(const b of document.querySelectorAll('[data-body]'))b.onclick=()=>liveSend({op:'body',body:b.dataset.body});for(const [id,op] of [['autonomy','autonomy'],['present','presence'],['barrier','obstacle']])liveEl(id).onchange=e=>liveSend({op,value:e.target.checked});liveEl('follow').onclick=()=>liveWorld?.setFollow(!liveWorld.follow);liveEl('camera').onclick=()=>liveWorld?.resetCamera();
// Voice I/O is optional and never changes simulated delivery status.
let voicePrevious=null,recognition=null;
const voiceSynth=window.speechSynthesis;
function liveSpeakText(text){
 if(!voiceSynth||!window.SpeechSynthesisUtterance||!text)return;
 const voice=localSpeechVoice(voiceSynth.getVoices(),text);
 if(!voice){liveText('voicestatus','No installed local voice for this language. Speech remains displayed as text.');return;}
 const u=new SpeechSynthesisUtterance(text);u.voice=voice;u.lang=voice.lang;
 u.onerror=()=>liveText('voicestatus','Local playback failed. Simulated receipt is not proof of audible delivery.');
 voiceSynth.speak(u);
}
function livePlayReceipts(s){
 const previous=voicePrevious;voicePrevious={identity:s.identity,time:s.time,messages:s.messages};
 if(!liveEl('speakoutput').checked||!voiceSynth||s.fault)return;
 for(const m of freshSpeechReceipts(previous,s))liveSpeakText(m.text);
}
liveEl('speakoutput').disabled=!voiceSynth||!window.SpeechSynthesisUtterance;
liveEl('speakoutput').onchange=e=>{voicePrevious=liveState?{identity:liveState.identity,time:liveState.time,messages:liveState.messages}:null;if(!e.target.checked)voiceSynth?.cancel();};
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
liveEl('dictate').disabled=!Recognition;
if(!Recognition)liveText('voicestatus','Speech recognition unavailable in this browser; type commands instead. Playback needs a local voice.');
liveEl('dictate').onclick=()=>{
 if(recognition){recognition.stop();return;}
 if(!Recognition)return;
 const r=new Recognition();recognition=r;r.lang=liveEl('voicelang').value;r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
 r.onresult=e=>{const text=reviewedTranscript(e);if(text===null){liveText('voicestatus','Transcript too long; dictate a shorter command.');return;}if(text){liveEl('command').value=text;liveEl('command').focus();liveText('voicestatus','Review the transcript, then select Send command or Interpret with model.');}};
 r.onerror=e=>liveText('voicestatus','Dictation unavailable: '+e.error);
 r.onend=()=>{recognition=null;liveEl('dictate').textContent='Dictate / review text';};
 try{r.start();liveEl('dictate').textContent='Stop dictation';liveText('voicestatus','Listening… Review text before sending.');}catch(e){recognition=null;liveText('voicestatus','Could not start dictation: '+e.message);}
};
window.addEventListener('pagehide',()=>{recognition?.abort();voiceSynth?.cancel();});
// Periodic polling is sequential; late responses from a command refresh are ignored. Closing the page does not send stop or save to the server.
async function liveLoop(){await livePoll();setTimeout(liveLoop,300);}liveControls();liveLoop();
