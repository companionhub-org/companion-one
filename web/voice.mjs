// Browser-side presentation only. These helpers never issue device commands.
// Ignore existing receipts on enable/reconnect, and never read notifications as speech.
export function freshSpeechReceipts(previous,current){
 if(!previous||previous.identity!==current.identity||current.time<previous.time)return [];
 const old=new Set(previous.messages.map(m=>m.id));
 return current.messages.filter(m=>!old.has(m.id)&&m.at>=previous.time&&m.channel==='speak'&&m.receipt==='deposited_in_simulated_channel'&&typeof m.text==='string'&&m.text.length>0&&m.text.length<=300);
}
export function localSpeechVoice(voices,text){
 const lang=/[а-яё]/iu.test(text)?'ru':'en';
 return voices.find(v=>v.localService===true&&String(v.lang).toLowerCase().split(/[-_]/)[0]===lang)??null;
}
export function reviewedTranscript(event){
 const final=[];
 for(let i=0;i<event.results.length;i++){const r=event.results[i];if(r.isFinal&&typeof r[0]?.transcript==='string')final.push(r[0].transcript);}
 const text=final.join(' ').trim();
 return text.length>300?null:text;
}
