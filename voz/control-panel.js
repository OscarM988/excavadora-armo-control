import {AudioManager} from './src/audio-manager.js';
import {interpret,validateProposal} from './src/ai-client.js';
import {validateDemoProposal,resolveDemo,mayHandoff} from './src/demo-intent.mjs';
import {CONFIG,CODES,MOVEMENTS} from './src/config.js';
import {validateCatalog} from './src/api-client.js';
import {CommandController} from './src/command-controller.js';

// Voz virtual o BANCO temporal: el transporte se delega al coordinador de CONTROL. No operación física.
export class ArmoVoicePanel {
 constructor({bar,eligible,token,catalog,view,onChange,log,mode,startBank,finishBank,sendBank,online,cancelBank,loadDemos,demoReady,handoffDemo}) {
  Object.assign(this,{eligible,token,catalog,view,onChange,log,mode,startBank,finishBank,sendBank,online,cancelBank,loadDemos,demoReady,handoffDemo});
  this.bank=null;this.closing=false;this.closeTask=null;
  this.activo=false; this.generation=0; this.blob=null; this.upload=null; this.proposal=null; this.moving=false;
  const button=this.button=document.createElement('button');button.type='button';button.className='armo-voice-toggle';button.textContent='🎙 Control por voz';button.disabled=true;button.setAttribute('aria-haspopup','dialog');bar.append(button);
  const dialog=this.dialog=document.createElement('dialog');dialog.className='armo-voice-dialog';dialog.setAttribute('aria-labelledby','armo-voice-title');
  // Static trusted markup; provider/user data is only inserted with textContent.
  dialog.innerHTML=`<header><h2 id="armo-voice-title">Control por voz · VIRTUAL</h2><button type="button" data-v="close" aria-label="Cerrar control por voz">Cerrar</button></header>
  <p class="armo-voice-note" data-v="note">Solo gemelo digital. No se envían movimientos a AWS. Al enviar el audio, se transmite al proveedor seleccionado. Evita datos privados.</p>
  <div data-v="bankBar" hidden><p data-v="bankState" role="status"></p><button type="button" data-v="rearm">Habilitar banco</button></div>
  <label>Proveedor IA <select data-v="provider"><option value="gemini">Google Gemini</option><option value="groq">Groq · Whisper + JSON</option></select></label>
  <label>Tipo de orden <select data-v="intent"><option value="movement">Movimiento / extras (1–13)</option><option value="demo-virtual">DEMO almacenada · virtual</option><option value="demo-bank">DEMO almacenada · preparar banco AWS</option></select></label>
  <canvas data-v="wave" width="420" height="48" aria-label="Onda de audio"></canvas>
  <p data-v="status" role="status" aria-live="polite">Micrófono inactivo</p>
  <div class="armo-voice-actions"><button type="button" data-v="record">Grabar (8 s)</button><button type="button" data-v="finish">Finalizar</button><button type="button" data-v="send">Enviar audio a IA</button><button type="button" data-v="cancelAudio">Cancelar audio</button></div>
  <p data-v="latency">Latencia IA: —</p><p data-v="code">Sin propuesta</p><pre data-v="json">Sin propuesta</pre>
  <div class="armo-voice-actions"><button type="button" data-v="confirm" class="armo-voice-confirm">Confirmar orden</button><button type="button" data-v="cancel">Cancelar propuesta</button><button type="button" data-v="stop" class="armo-voice-stop">■ DETENER (Esc)</button></div>
  <p data-v="expiry" aria-live="polite">Sin propuesta vigente</p><p data-v="event" role="status">Sin órdenes ejecutadas</p>`;
  document.body.append(dialog);this.el=key=>dialog.querySelector(`[data-v="${key}"]`);
  this.audio=new AudioManager({onState:s=>{this.state=s;this.text('status',({idle:'Micrófono inactivo',permission:'Solicitando permiso…',recording:'Grabando…',finishing:'Finalizando…'})[s]);this.paint();},onWave:(d,ms)=>this.wave(d,ms),onBlob:b=>{if(!this.activo)return;this.blob=b;this.text('status',`Audio listo · ${(b.size/1024).toFixed(1)} KiB`);this.paint();},onError:m=>{this.stop('Error de audio');this.text('status',m);}});
  // Confirmación dentro de la página: no usa window.confirm ni suspende el foco del navegador.
  const consent=this.consent=document.createElement('dialog');consent.className='armo-voice-dialog';consent.setAttribute('aria-labelledby','armo-bank-consent-title');
  consent.innerHTML=`<h2 id="armo-bank-consent-title">Confirmar banco REST/WSS</h2><p>Solo pruebas de comunicación. Se escribirán registros reales en AWS. No autoriza operación física.</p><label><span><input type="checkbox" data-consent="check"> Confirmo que batería, actuadores y ESP8266 están físicamente desconectados y no hay otros clientes escribiendo comandos.</span></label><div class="armo-voice-actions"><button type="button" data-consent="accept" disabled>Aceptar banco sin hardware</button><button type="button" data-consent="cancel" autofocus>Cancelar</button></div>`;
  document.body.append(consent);this.consentCheck=consent.querySelector('[data-consent="check"]');this.consentAccept=consent.querySelector('[data-consent="accept"]');
  this.consentCheck.onchange=()=>{this.consentAccept.disabled=!this.consentCheck.checked;};
  this.consentAccept.onclick=()=>this.acceptConsent();
  consent.querySelector('[data-consent="cancel"]').onclick=()=>this.cancelConsent('Consentimiento cancelado');
  consent.addEventListener('cancel',e=>{e.preventDefault();this.cancelConsent('Consentimiento cancelado por Escape');});
  this.state='idle';button.onclick=()=>this.open();this.el('close').onclick=()=>void this.close('Ventana cerrada');
  this.el('rearm').onclick=()=>{if(this.bank&&!this.closing&&this.eligible()){this.clearCapture();this.bank.arm('bench');this.paint();}};
  this.el('record').onclick=()=>{if(!this.activo||this.closing||!this.eligible()||this.moving||(this.bank&&(!this.bank.armed||!this.bank.benchReady||this.bank.busy||this.bank.active||this.bank.stopTask||this.bank.stopUncertain)))return;this.clearCapture();this.text('latency','Latencia IA: —');void this.audio.start();};
  this.el('finish').onclick=()=>this.audio.finish();this.el('send').onclick=()=>void this.sendAudio();
  this.el('cancelAudio').onclick=()=>{this.clearCapture();this.text('status','Audio descartado');};
  this.el('intent').onchange=()=>{this.clearCapture();this.text('status','Tipo cambiado; graba nuevamente.');};
  this.el('provider').onchange=()=>{this.clearCapture();this.text('status','Proveedor cambiado; graba nuevamente.');};
  this.el('confirm').onclick=()=>this.confirm();this.el('cancel').onclick=()=>{this.clearCapture();this.text('event','Propuesta cancelada');};
  this.el('stop').onclick=()=>this.stop('DETENER directo, sin IA');
  dialog.addEventListener('cancel',e=>{e.preventDefault();this.stop('DETENER por Escape');});
  dialog.addEventListener('close',()=>{if(this.activo)this.close('Ventana cerrada');});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.interrupt('Pantalla oculta');});
  window.addEventListener('pagehide',()=>this.interrupt('Página cerrada'));
  window.addEventListener('offline',()=>this.interrupt('Sin red'));
  window.addEventListener('blur',()=>this.interrupt('Pérdida de foco'));
  this.wave(null,0);this.paint();
 }
 text(k,s){this.el(k).textContent=s;}
 wave(data,ms){const canvas=this.el('wave'),ctx=canvas.getContext('2d');if(!ctx)return;const w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.beginPath();ctx.strokeStyle='#0284c7';ctx.lineWidth=2;if(data){for(let i=0;i<data.length;i++){const x=i*w/(data.length-1),y=data[i]*h/256;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}this.text('status',`Grabando · ${(Math.min(ms,8000)/1000).toFixed(1)} / 8 s`);}else{ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);}ctx.stroke();}
 paint(){
  const bank=this.bank,busy=!!this.upload||this.state!=='idle'||this.moving||!!(bank?.busy||bank?.active||bank?.stopTask),valid=this.activo&&!this.closing&&this.eligible();
  const ready=!bank||(bank.armed&&bank.benchReady&&!bank.stopUncertain),order=this.proposal?.p;
  this.button.disabled=!this.activo&&!this.eligible();this.el('record').disabled=!valid||busy||!ready;this.el('finish').disabled=this.state!=='recording';this.el('send').disabled=!valid||busy||!this.blob||!ready;this.el('provider').disabled=busy||this.closing;this.el('cancelAudio').disabled=this.moving||!!bank?.active||this.closing;this.el('cancel').disabled=this.moving||!!bank?.active||this.closing;
  this.el('intent').disabled=busy||this.closing||!!bank||!this.demoReady?.();
  this.el('confirm').disabled=!valid||busy||!ready||!order||performance.now()>=this.proposal.until||(bank&&order.codigo===8);
  this.el('bankBar').hidden=!bank;this.el('rearm').disabled=!valid||!bank||bank.armed||busy||bank.stopUncertain;
  if(bank)this.text('bankState',bank.stopUncertain&&!bank.stopInFlight?'STOP incierto · cerrar y revisar; no rearmar':bank.busy?'Esperando HTTP/WSS…':!bank.armed?'Banco desarmado · habilítalo nuevamente':bank.benchReady?'Banco preparado · confirma cada propuesta':'Primero pulsa DETENER y verifica HTTP/WSS');
 }
 dismissConsent(){if(this.consent.open)this.consent.close();this.consentCheck.checked=false;this.consentAccept.disabled=true;}
 cancelConsent(reason){if(!this.consent.open)return;this.dismissConsent();this.log('Voz: '+reason+' · banco no habilitado');this.cancelBank(reason);}
 interrupt(reason){if(this.consent.open)this.cancelConsent(reason);else void this.close(reason);}
 acceptConsent(){
  if(!this.consent.open||!this.consentCheck.checked)return;
  if(document.hidden||!document.hasFocus()||!this.eligible()||this.mode()!=='bench'){this.cancelConsent('Condiciones del banco cambiaron');return;}
  this.dismissConsent();this.open(true);
 }
 sync(){if(this.consent.open&&(!this.eligible()||document.hidden||!document.hasFocus()||this.mode()!=='bench'))this.cancelConsent('Control no disponible');else if(this.activo&&!this.closing&&!this.eligible())void this.close('Control no disponible');else this.paint();}
 open(confirmed=false){
  if(this.activo||this.closing||this.consent.open||!this.eligible())return;
  try{validateCatalog(this.catalog());}catch{this.log('Voz: catálogo 1–13 no verificado');return;}
  const real=this.mode()==='bench';
  if(confirmed&&!real)return;
  if(real&&(document.hidden||!document.hasFocus())){this.cancelBank('Banco sin foco');return;}
  if(real&&!confirmed){
   this.consentCheck.checked=false;this.consentAccept.disabled=true;
   try{this.consent.showModal();}catch{this.cancelBank('No se pudo abrir confirmación del banco');}
   return;
  }
  if(real&&!this.startBank()){this.log('Voz: banco no disponible; verifica DETENER manual y espera las solicitudes pendientes.');this.cancelBank('Banco no disponible');return;}
  this.activo=true;this.el('intent').value='movement';
  if(real){
   this.bank=new CommandController({view:code=>{if(!this.view(code)&&code!==13)throw Error('Visor no disponible');},log:(kind,msg)=>{this.text('event',kind+' · '+msg);this.log('Voz '+kind+': '+msg);},paint:()=>this.paint(),token:this.token,catalog:()=>validateCatalog(this.catalog()),online:this.online,send:this.sendBank,benchAllowed:true,origin:'VOZ_CONTROL_BANCO'});
   this.dialog.querySelector('h2').textContent='Control por voz · BANCO REST/WSS';
   this.text('note','BANCO EXCLUSIVO: escribe en AWS. Hardware físicamente desconectado. DEMO queda fuera del banco integrado. Al enviar audio se transmite al proveedor seleccionado.');
   if(!this.bank.arm('bench')){void this.close('No fue posible preparar banco');return;}
  }else{this.bank=null;this.dialog.querySelector('h2').textContent='Control por voz · VIRTUAL';this.text('note','Solo gemelo digital. No se envían movimientos a AWS. Al enviar audio se transmite al proveedor seleccionado. Evita datos privados.');this.view(13);}
  try{this.dialog.showModal();}catch{void this.close('No se pudo abrir la ventana');return;}
  this.watch=setInterval(()=>this.sync(),200);this.text('event',real?'Banco habilitado: primero pulsa DETENER.':'Voz virtual habilitada; controles manuales bloqueados.');this.paint();this.onChange();
 }
 event(data){if(!this.bank)return;this.bank.event(data);if(data?.tipo==='movimiento_individual'&&Number(data.id_vehiculo)===CONFIG.vehicle&&data.movimiento?.origen!=='VOZ_CONTROL_BANCO'){this.bank.stopUncertain=true;if(!this.closing)void this.close('Evento de otro controlador; banco desarmado');}}
 invalidate(){clearTimeout(this.expiryTimer);this.proposal=null;this.text('expiry','Sin propuesta vigente');}
 clearCapture(){++this.generation;this.upload?.abort();this.upload=null;this.blob=null;this.audio.cancel();this.invalidate();this.text('code','Sin propuesta');this.text('json','Sin propuesta');this.paint();}
 async sendAudio(){if(!this.activo||this.closing||!this.eligible()||!this.blob||this.upload||this.moving||this.state!=='idle'||(this.bank&&(!this.bank.armed||!this.bank.benchReady||this.bank.busy||this.bank.active||this.bank.stopTask||this.bank.stopUncertain)))return;this.invalidate();const g=++this.generation,b=this.blob;this.blob=null;const ac=this.upload=new AbortController(),t=performance.now(),provider=this.el('provider').value,destination=this.el('intent').value;this.text('status','Interpretando audio…');this.paint();try{const demo=destination!=='movement';if(demo&&(this.bank||!this.demoReady?.()))throw Error('DEMO no disponible en este modo');const raw=await interpret(b,provider,this.token(),ac.signal,demo?'demo':'movement');const p=demo?validateDemoProposal(raw):validateProposal(raw);if(g!==this.generation||!this.activo||!this.eligible())return;const cat=validateCatalog(this.catalog());this.text('latency',`Latencia IA: ${Math.round(performance.now()-t)} ms`);this.text('json',JSON.stringify(p,null,2));this.text('code',p.valido?(demo?(p.accion==='ejecutar'?`DEMO almacenada / ID ${p.id_demo}`:'Propuesta de cancelación'):`${p.codigo} · ${CODES[p.codigo]} / ID ${cat.get(p.codigo).id}`):'Propuesta rechazada');this.text('status','Audio enviado al proveedor');if(demo&&p.valido&&p.accion==='cancelar'){this.text('event','No hay DEMO propia activa. Durante una DEMO usa DETENER directo.');}else if(p.valido&&this.bank&&p.codigo===8){this.text('event','DEMO por voz permanece virtual; no se envía al banco integrado.');}else if(p.valido){this.proposal={p,destination,until:performance.now()+CONFIG.proposalMs};this.text('expiry','Confirma antes de 10 segundos');this.expiryTimer=setTimeout(()=>{this.invalidate();this.paint();},CONFIG.proposalMs);}this.log(`Voz ${provider}: ${p.valido?'propuesta '+(demo?'DEMO '+(p.id_demo??p.accion):p.codigo):'rechazada'}`);}catch(e){if(g!==this.generation)return;this.close('Error IA: '+e.message);this.log('Voz: '+e.message);}finally{if(g===this.generation){this.upload=null;this.paint();}}}
 async confirm(){
  const item=this.proposal;this.invalidate();
  if(!item||performance.now()>=item.until||!this.activo||this.closing||!this.eligible()||this.moving||this.upload||this.state!=='idle'){this.paint();return;}
  try{validateCatalog(this.catalog());}catch{void this.close('Catálogo no disponible');return;}
  if(item.destination&&item.destination!=='movement'){
   if(this.bank||!this.demoReady?.()||this.el('intent').value!==item.destination){this.paint();return;}
   const g=this.generation,session=this.token();this.moving=true;this.paint();
   try{
    const p=validateDemoProposal(item.p);if(!p.valido||p.accion!=='ejecutar')return;
    const row=resolveDemo(p.id_demo,await this.loadDemos(),CONFIG.vehicle);
    if(g!==this.generation||!this.activo||this.closing||!this.eligible()||!document.hasFocus()||document.hidden||!mayHandoff({until:item.until,now:performance.now(),session,currentSession:this.token(),available:!!this.demoReady?.(),destination:item.destination}))return;
    this.log('Voz: confirmación DEMO '+row.id_demo+' · '+item.destination);
    this.moving=false;await this.close('Transferencia DEMO confirmada');
    this.handoffDemo({row,destination:item.destination,until:item.until,session});
   }catch(e){this.log('Voz DEMO: '+e.message);if(this.activo)this.text('event','DEMO no iniciada: '+e.message);}
   finally{if(g===this.generation){this.moving=false;this.paint();}}return;
  }
  const p=validateProposal(item.p);
  if(this.bank){if(!this.bank.armed||!this.bank.benchReady||this.bank.busy||this.bank.active||this.bank.stopTask||p.codigo===8){this.paint();return;}this.bank.offer(p);await this.bank.confirm();this.paint();return;}
  if(p.codigo===13){await this.stop('DETENER confirmado');return;}
  if(!this.view(p.codigo)){void this.close('Visor no disponible');return;}
  this.log(`Voz: confirmación ${p.codigo} · ${CODES[p.codigo]} · solo virtual`);this.text('event',`${CODES[p.codigo]} · SIMULADO (sin REST)`);
  if(MOVEMENTS.has(p.codigo)||p.codigo===8){this.moving=true;this.timer=setTimeout(()=>void this.stop('Duración virtual cumplida'),p.codigo===8?1500:p.duracion_ms);}this.paint();
 }
 async stop(reason){
  clearTimeout(this.timer);this.moving=false;this.clearCapture();
  if(this.bank){await this.bank.stop(reason);this.paint();return;}
  if(this.activo)this.view(13);this.text('event',reason);this.log('Voz STOP: '+reason);this.paint();
 }
 close(reason='Voz cerrada'){
  if(this.consent.open)this.dismissConsent();
  if(this.closeTask)return this.closeTask;
  if(!this.activo)return Promise.resolve();
  this.closing=true;clearInterval(this.watch);const bank=this.bank;
  this.closeTask=Promise.resolve().then(async()=>{
   try{this.clearCapture();if(bank)await bank.disarm(reason);else await this.stop(reason);}
   catch(e){if(bank)bank.stopUncertain=true;this.log('Voz: cierre incierto · '+e.message);}
   finally{
    if(bank)this.finishBank(bank.stopUncertain);
    this.bank=null;this.activo=false;this.closing=false;this.closeTask=null;if(this.dialog.open)this.dialog.close();this.onChange();this.paint();
   }
  });this.paint();return this.closeTask;
 }
}
