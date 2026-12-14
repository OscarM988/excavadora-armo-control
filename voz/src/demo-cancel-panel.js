import {AudioManager} from './audio-manager.js';
import {interpret} from './ai-client.js';
import {DemoCancelGate} from './demo-cancel.mjs';

// Non-modal, cancel-only controls. No movement or start API is exposed here.
export class DemoCancelPanel {
 constructor({parent,target,cancel,log}){
  Object.assign(this,{target,log});this.gate=new DemoCancelGate({target,cancel});this.state='idle';
  const box=this.box=document.createElement('div');box.hidden=true;box.style.cssText='flex-basis:100%;border:1px solid #cbd5e1;border-radius:8px;padding:8px;display:none;gap:6px;flex-wrap:wrap;align-items:center';
  box.innerHTML=`<strong>Cancelar DEMO por voz</strong><label> IA <select data-c="provider"><option value="gemini">Gemini</option><option value="groq">Groq</option></select></label><button type="button" data-c="record">Grabar (máx. 8 s)</button><button type="button" data-c="finish">Finalizar</button><button type="button" data-c="send">Enviar audio</button><button type="button" data-c="confirm">Confirmar cancelación</button><button type="button" data-c="discard">Descartar audio/propuesta</button><p style="flex-basis:100%;margin:0">Audio enviado al proveedor solo al pulsar Enviar. Para detener de inmediato usa DETENER del panel principal.</p><p style="flex-basis:100%;margin:0" data-c="status" role="status"></p><pre style="flex-basis:100%;white-space:pre-wrap;margin:0" data-c="json"></pre>`;
  parent.append(box);this.el=k=>box.querySelector(`[data-c="${k}"]`);
  this.audio=new AudioManager({onState:s=>{this.state=s;this.paint();},onWave:()=>{},onBlob:b=>{if(this.gate.valid(this.ticket)){this.blob=b;this.say('Audio listo. Pulsa Enviar audio.');}this.paint();},onError:m=>{this.reset();this.say(m+' · usa DETENER directo.');}});
  this.el('record').onclick=()=>{if(!this.target()||this.state!=='idle'||this.upload)return;this.reset();this.ticket=this.gate.begin();if(!this.ticket)return;this.say('Pronuncia «Cancelar demo» y pulsa Finalizar.');this.paint();void this.audio.start();};
  this.el('finish').onclick=()=>this.audio.finish();this.el('send').onclick=()=>void this.send();
  this.el('confirm').onclick=()=>{try{if(this.gate.confirm()){this.log('Voz DEMO: cancelación confirmada');this.reset();}else{this.reset();this.say('Propuesta vencida o DEMO terminada.');}}catch(e){this.reset();this.log('Voz DEMO: '+e.message);}this.paint();};
  this.el('discard').onclick=()=>{this.reset();this.say('Audio y propuesta descartados.');};
  this.el('provider').onchange=()=>this.reset();
  for(const event of ['blur','offline','pagehide'])window.addEventListener(event,()=>this.reset());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.reset();});
  this.paint();
 }
 say(s){this.el('status').textContent=s;}
 reset(){this.ticket=null;this.gate.clear();this.blob=null;const ac=this.upload;this.upload=null;ac?.abort();clearTimeout(this.expiry);this.audio.cancel();this.el('json').textContent='';this.say('');this.paint();}
 paint(){
  if(this.ticket&&!this.gate.valid(this.ticket)){this.reset();return;}
  const active=!!this.target(),busy=this.state!=='idle'||!!this.upload;
  this.box.hidden=!active;this.box.style.display=active?'flex':'none';
  this.el('record').disabled=!active||busy;this.el('finish').disabled=!active||this.state!=='recording';this.el('send').disabled=!active||busy||!this.blob||!this.gate.valid(this.ticket);this.el('provider').disabled=busy;this.el('confirm').disabled=!active||busy||!this.gate.ready();
 }
 async send(){
  const ticket=this.ticket,b=this.blob;if(!b||this.upload||this.state!=='idle'||!this.gate.valid(ticket))return;
  this.blob=null;const ac=this.upload=new AbortController(),provider=this.el('provider').value;this.say('Interpretando cancelación…');this.paint();
  try{const p=await interpret(b,provider,ticket.session,ac.signal,'demo');if(this.upload!==ac||!this.gate.valid(ticket))return;
   this.el('json').textContent=JSON.stringify(p,null,2);const ok=this.gate.offer(ticket,p);this.say(ok?'Confirma la cancelación antes de 10 s y mientras siga la misma DEMO.':'Solo se admite una propuesta válida de cancelar DEMO.');
   if(ok)this.expiry=setTimeout(()=>{if(this.ticket===ticket){this.gate.proposal=null;this.say('Propuesta vencida. Usa DETENER directo.');this.paint();}},10000);
  }catch(e){if(this.upload===ac){this.say('Interpretación no disponible · usa DETENER directo.');this.log('Voz DEMO: '+e.message);}}
  finally{if(this.upload===ac){this.upload=null;this.paint();}}
 }
}
