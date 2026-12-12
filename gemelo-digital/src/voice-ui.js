import {VoiceGate,VOICE_LABELS,VOICE_DURATION_MS} from './voice-command.js';
export function bindVoice({ready,stop,execute}){
 const $=id=>document.getElementById(id),dialog=$('voice-dialog'),input=$('voice-text'),status=$('voice-status'),confirm=$('voice-confirm'),listen=$('voice-listen');
 const gate=new VoiceGate();let recognition=null,generation=0,listenTimer=null,confirmTimer=null;
 const supported=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;
 function endListen(){generation++;clearTimeout(listenTimer);listenTimer=null;const r=recognition;recognition=null;if(r){try{r.abort();}catch{}}listen.disabled=!supported;}
 function clear(){clearTimeout(confirmTimer);confirmTimer=null;gate.clear();confirm.disabled=true;}
 function cancel(){endListen();clear();if(dialog.open)dialog.close();input.value='';}
 function active(){return dialog.open&&ready()&&!document.hidden;}
 function interpret(text){endListen();clear();if(!active())return;const code=gate.propose(text,performance.now());if(code===13){stop('STOP por voz o texto');return;}if(code===null){status.textContent='Orden no reconocida. Usa una frase exacta de la lista.';return;}status.textContent=VOICE_LABELS[code]+(code<=4||[9,10,11,12].includes(code)?' · máximo 1.5 s':'')+' · confirma para ejecutar.';confirm.disabled=false;confirmTimer=setTimeout(()=>{clear();status.textContent='Confirmación vencida. Interpreta la orden nuevamente.';},10000);}
 $('voice-open').onclick=()=>{if(!ready())return;stop('Preparando control por voz');input.value='';status.textContent=supported?'Pulsa Escuchar o escribe una orden.':'Micrófono no compatible; usa texto.';dialog.showModal();listen.disabled=!supported;};
 $('voice-close').onclick=()=>stop('Orden de voz cancelada');$('voice-stop').onclick=()=>stop('STOP virtual');dialog.addEventListener('cancel',e=>{e.preventDefault();stop('Orden de voz cancelada');});
 input.addEventListener('input',()=>{endListen();clear();status.textContent='Pulsa Interpretar para validar la orden.';});$('voice-parse').onclick=()=>interpret(input.value);
 listen.onclick=()=>{if(!supported||!active())return;endListen();clear();const token=generation;try{const r=new supported();recognition=r;r.lang='es-MX';r.continuous=false;r.interimResults=false;r.maxAlternatives=1;listen.disabled=true;status.textContent='Escuchando una orden…';r.onresult=e=>{if(token!==generation||!active())return;const result=e.results[e.resultIndex??0];if(!result?.isFinal)return;input.value=result[0].transcript;interpret(input.value);};r.onerror=e=>{if(token!==generation)return;endListen();status.textContent='Reconocimiento no disponible ('+e.error+'). Escribe la orden.';};r.onend=()=>{if(token!==generation)return;endListen();status.textContent='No se recibió una orden final. Intenta nuevamente o escribe.';};r.start();listenTimer=setTimeout(()=>{if(token===generation){endListen();status.textContent='Tiempo de escucha agotado.';}},8000);}catch{endListen();status.textContent='No se pudo iniciar el micrófono. Usa texto.';}};
 confirm.onclick=()=>{if(!active())return;const code=gate.consume(performance.now());clear();if(code===null){status.textContent='Confirmación vencida o cancelada.';return;}stop('Cambio a entrada por voz');if(ready()&&!document.hidden)execute(code,VOICE_DURATION_MS);};
 return {cancel};
}
