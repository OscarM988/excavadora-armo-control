import {AudioManager} from './src/audio-manager.js';
import {interpret,validateProposal} from './src/ai-client.js';
import {CONFIG,CODES,MOVEMENTS} from './src/config.js';
import {validateCatalog} from './src/api-client.js';

// Exclusively virtual. No sendMovement, no controller REST calls, no new login.
export class ArmoVoicePanel {
 constructor({bar,eligible,token,catalog,view,onChange,log}) {
  Object.assign(this,{eligible,token,catalog,view,onChange,log});
  this.activo=false; this.generation=0; this.blob=null; this.upload=null; this.proposal=null; this.moving=false;
  const button=this.button=document.createElement('button');button.type='button';button.className='armo-voice-toggle';button.textContent='🎙 Control por voz';button.disabled=true;button.setAttribute('aria-haspopup','dialog');bar.append(button);
  const dialog=this.dialog=document.createElement('dialog');dialog.className='armo-voice-dialog';dialog.setAttribute('aria-labelledby','armo-voice-title');
  // Static trusted markup; provider/user data is only inserted with textContent.
  dialog.innerHTML=`<header><h2 id="armo-voice-title">Control por voz · VIRTUAL</h2><button type="button" data-v="close" aria-label="Cerrar control por voz">Cerrar</button></header>
  <p class="armo-voice-note">Solo gemelo digital. No se envían movimientos a AWS. Al enviar el audio, se transmite al proveedor seleccionado. Evita datos privados.</p>
  <label>Proveedor IA <select data-v="provider"><option value="gemini">Google Gemini</option><option value="groq">Groq · Whisper + JSON</option></select></label>
  <canvas data-v="wave" width="420" height="48" aria-label="Onda de audio"></canvas>
  <p data-v="status" role="status" aria-live="polite">Micrófono inactivo</p>
  <div class="armo-voice-actions"><button type="button" data-v="record">Grabar (8 s)</button><button type="button" data-v="finish">Finalizar</button><button type="button" data-v="send">Enviar audio a IA</button><button type="button" data-v="cancelAudio">Cancelar audio</button></div>
  <p data-v="latency">Latencia IA: —</p><p data-v="code">Sin propuesta</p><pre data-v="json">Sin propuesta</pre>
  <div class="armo-voice-actions"><button type="button" data-v="confirm" class="armo-voice-confirm">Confirmar orden</button><button type="button" data-v="cancel">Cancelar propuesta</button><button type="button" data-v="stop" class="armo-voice-stop">■ DETENER (Esc)</button></div>
  <p data-v="expiry" aria-live="polite">Sin propuesta vigente</p><p data-v="event" role="status">Sin órdenes ejecutadas</p>`;
  document.body.append(dialog);this.el=key=>dialog.querySelector(`[data-v="${key}"]`);
  this.audio=new AudioManager({onState:s=>{this.state=s;this.text('status',({idle:'Micrófono inactivo',permission:'Solicitando permiso…',recording:'Grabando…',finishing:'Finalizando…'})[s]);this.paint();},onWave:(d,ms)=>this.wave(d,ms),onBlob:b=>{if(!this.activo)return;this.blob=b;this.text('status',`Audio listo · ${(b.size/1024).toFixed(1)} KiB`);this.paint();},onError:m=>{this.stop('Error de audio');this.text('status',m);}});
  this.state='idle';button.onclick=()=>this.open();this.el('close').onclick=()=>this.close('Ventana cerrada');
  this.el('record').onclick=()=>{if(!this.activo||!this.eligible()||this.moving)return;this.clearCapture();this.text('latency','Latencia IA: —');void this.audio.start();};
  this.el('finish').onclick=()=>this.audio.finish();this.el('send').onclick=()=>void this.sendAudio();
  this.el('cancelAudio').onclick=()=>{this.clearCapture();this.text('status','Audio descartado');};
  this.el('provider').onchange=()=>{this.clearCapture();this.text('status','Proveedor cambiado; graba nuevamente.');};
  this.el('confirm').onclick=()=>this.confirm();this.el('cancel').onclick=()=>{this.clearCapture();this.text('event','Propuesta cancelada');};
  this.el('stop').onclick=()=>this.stop('DETENER directo, sin IA');
  dialog.addEventListener('cancel',e=>{e.preventDefault();this.stop('DETENER por Escape');});
  dialog.addEventListener('close',()=>{if(this.activo)this.close('Ventana cerrada');});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.close('Pantalla oculta');});
  window.addEventListener('pagehide',()=>this.close('Página cerrada'));
  window.addEventListener('offline',()=>this.close('Sin red'));
  window.addEventListener('blur',()=>this.close('Pérdida de foco'));
  this.wave(null,0);this.paint();
 }
 text(k,s){this.el(k).textContent=s;}
 wave(data,ms){const canvas=this.el('wave'),ctx=canvas.getContext('2d');if(!ctx)return;const w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.beginPath();ctx.strokeStyle='#0284c7';ctx.lineWidth=2;if(data){for(let i=0;i<data.length;i++){const x=i*w/(data.length-1),y=data[i]*h/256;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}this.text('status',`Grabando · ${(Math.min(ms,8000)/1000).toFixed(1)} / 8 s`);}else{ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);}ctx.stroke();}
 paint(){const busy=!!this.upload||this.state!=='idle'||this.moving,valid=this.activo&&this.eligible();this.button.disabled=!this.activo&&!this.eligible();this.el('record').disabled=!valid||busy;this.el('finish').disabled=this.state!=='recording';this.el('send').disabled=!valid||busy||!this.blob;this.el('provider').disabled=busy;this.el('cancelAudio').disabled=this.moving;this.el('cancel').disabled=this.moving;this.el('confirm').disabled=!valid||busy||!this.proposal||performance.now()>=this.proposal.until;}
 sync(){if(this.activo&&!this.eligible())this.close('Control no disponible');else this.paint();}
 open(){if(this.activo||!this.eligible())return;try{validateCatalog(this.catalog());}catch{this.log('Voz: catálogo 1–13 no verificado');return;}this.activo=true;this.view(13);try{this.dialog.showModal();}catch{this.activo=false;this.onChange();return;}this.watch=setInterval(()=>this.sync(),200);this.text('event','Voz virtual habilitada; controles manuales bloqueados.');this.paint();this.onChange();}
 invalidate(){clearTimeout(this.expiryTimer);this.proposal=null;this.text('expiry','Sin propuesta vigente');}
 clearCapture(){++this.generation;this.upload?.abort();this.upload=null;this.blob=null;this.audio.cancel();this.invalidate();this.text('code','Sin propuesta');this.text('json','Sin propuesta');this.paint();}
 async sendAudio(){if(!this.activo||!this.eligible()||!this.blob||this.upload||this.moving||this.state!=='idle')return;this.invalidate();const g=++this.generation,b=this.blob;this.blob=null;const ac=this.upload=new AbortController(),t=performance.now(),provider=this.el('provider').value;this.text('status','Interpretando audio…');this.paint();try{const p=validateProposal(await interpret(b,provider,this.token(),ac.signal));if(g!==this.generation||!this.activo||!this.eligible())return;const cat=validateCatalog(this.catalog());this.text('latency',`Latencia IA: ${Math.round(performance.now()-t)} ms`);this.text('json',JSON.stringify(p,null,2));this.text('code',p.valido?`${p.codigo} · ${CODES[p.codigo]} / ID ${cat.get(p.codigo).id}`:'Propuesta rechazada');this.text('status','Audio enviado al proveedor');if(p.valido){this.proposal={p,until:performance.now()+CONFIG.proposalMs};this.text('expiry','Confirma antes de 10 segundos');this.expiryTimer=setTimeout(()=>{this.invalidate();this.paint();},CONFIG.proposalMs);}this.log(`Voz ${provider}: ${p.valido?'propuesta '+p.codigo:'rechazada'}`);}catch(e){if(g!==this.generation)return;this.close('Error IA: '+e.message);this.log('Voz: '+e.message);}finally{if(g===this.generation){this.upload=null;this.paint();}}}
 confirm(){const item=this.proposal;this.invalidate();if(!item||performance.now()>=item.until||!this.activo||!this.eligible()||this.moving||this.upload||this.state!=='idle'){this.paint();return;}try{validateCatalog(this.catalog());}catch{this.close('Catálogo no disponible');return;}const p=validateProposal(item.p);if(p.codigo===13){this.stop('DETENER confirmado');return;}if(!this.view(p.codigo)){this.close('Visor no disponible');return;}this.log(`Voz: confirmación ${p.codigo} · ${CODES[p.codigo]} · solo virtual`);this.text('event',`${CODES[p.codigo]} · SIMULADO (sin REST)`);if(MOVEMENTS.has(p.codigo)||p.codigo===8){this.moving=true;this.timer=setTimeout(()=>this.stop('Duración virtual cumplida'),p.codigo===8?1500:p.duracion_ms);}this.paint();}
 stop(reason){clearTimeout(this.timer);this.moving=false;if(this.activo)this.view(13);this.clearCapture();this.text('event',reason);this.log('Voz STOP: '+reason);this.paint();}
 close(reason='Voz cerrada'){if(!this.activo)return;this.stop(reason);this.activo=false;clearInterval(this.watch);if(this.dialog.open)this.dialog.close();this.onChange();this.paint();}
}
