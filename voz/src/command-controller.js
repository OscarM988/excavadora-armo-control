import {CONFIG,CODES,MOVEMENTS} from './config.js';
import {sendMovement} from './api-client.js';
import {validateProposal} from './ai-client.js';

// Banco de comunicaciones: nunca utilizar con hardware conectado.
// La aceptación HTTP y el evento WSS no son confirmación física.
export class CommandController {
 constructor({view,log,paint,token,catalog,online,clock=()=>performance.now(),send=sendMovement,benchAllowed=CONFIG.benchEnabled,origin='VOZ_BANCO'}) {
  Object.assign(this,{view,log,paint,token,catalog,online,clock,send,benchAllowed,origin});
  if(benchAllowed&&!CONFIG.benchEnabled&&send===sendMovement)throw Error("Banco integrado requiere coordinador inyectado");
  this.stopTask=null;
  this.mode='local'; this.armed=false; this.proposal=null; this.active=null;
  this.busy=false; this.seq=0; this.stopUncertain=false; this.benchReady=false;
  this.pending=null; this.stopInFlight=false; this.disarmEpoch=0;
 }
 arm(mode) {
  if(this.stopTask||this.busy||this.active||this.stopUncertain||!['local','bench'].includes(mode))return false;
  if(mode==='bench'&&(!this.benchAllowed||!this.token()||!this.online()||this.catalog().size!==13))return false;
  if(this.mode!==mode)this.benchReady=false;
  this.mode=mode; this.armed=true; this.invalidate();
  if(mode==='bench'&&!this.benchReady)this.log('Banco','Primero pulsa DETENER y comprueba HTTP y WSS. Después habilita el banco nuevamente.');
  this.paint(); return true;
 }
 invalidate(){clearTimeout(this.expiry);this.proposal=null;this.paint();}
 offer(p){this.invalidate();p=validateProposal(p);if(!p.valido)return;this.proposal={p,expires:this.clock()+CONFIG.proposalMs};this.expiry=setTimeout(()=>this.invalidate(),CONFIG.proposalMs);this.paint();}
 cancelPending(reason){const op=this.pending;if(!op)return;this.pending=null;clearTimeout(op.timer);op.reject(Error(reason));}
 async transaction(code) {
  const id=this.catalog().get(code)?.id, token=this.token();
  if(!id||!token||(code!==13&&!this.online()))throw Error('Sesión, catálogo o WSS no disponible');
  const wsAvailable=this.online();
  if(this.pending)throw Error('Existe una orden en seguimiento');
  const op={id,code,at:Date.now(),httpDone:false,seen:false};
  const event=new Promise((resolve,reject)=>{op.resolve=resolve;op.reject=reject;});
  this.pending=op;
  op.timer=setTimeout(()=>op.reject(Error('Evento WSS no recibido dentro del límite')),CONFIG.timeout);
  const t=this.clock();
  const http=(async()=>{
   const r=await this.send(id,token);
   if(r?.persistido!==true||Number(r.id_vehiculo)!==CONFIG.vehicle||Number(r.id_comando)!==id||Number(r.codigo)!==code||r.origen!==this.origin)throw Error('Respuesta HTTP no coincide con la orden');
   op.httpDone=true;
   this.log('HTTP',`${CODES[code]} · ${Math.round(this.clock()-t)} ms · persistido=true`);
   return r;
  })();
  try{if(code===13&&!wsAvailable){op.resolve(null);await http;throw Error("STOP HTTP registrado; WSS no disponible para verificarlo");}await Promise.all([http,event]);}
  finally{clearTimeout(op.timer);if(this.pending===op)this.pending=null;}
 }
 async confirm(){
  const item=this.proposal;this.invalidate();
  if(this.stopTask||!item||this.clock()>=item.expires||!this.armed||this.active||this.busy||!this.token())return;
  const p=item.p,cat=this.catalog();if(cat.size!==13||!cat.has(p.codigo)){this.log('Catálogo','Orden no validada');return;}
  if(this.mode==='bench'&&!this.benchReady&&p.codigo!==13){this.log('Banco','Primero verifica DETENER');return;}
  if(p.codigo===13){await this.stop('STOP confirmado');return;}
  const ticket=++this.seq;this.active={ticket,code:p.codigo,mode:this.mode};
  this.log('Confirmación',`${p.codigo} · ${CODES[p.codigo]}`);this.paint();
  if(this.mode==='local'){
   this.view(p.codigo);this.log('Simulación','Sin REST ni movimiento físico');
   if(MOVEMENTS.has(p.codigo))this.timer=setTimeout(()=>void this.stop('Duración simulada cumplida'),p.duracion_ms);
   else{this.active=null;this.paint();}return;
  }
  if(!this.benchAllowed||!this.online()){await this.disarm('Banco no disponible');return;}
  this.busy=true;this.paint();
  try{
   await this.transaction(p.codigo);
   if(ticket!==this.seq||!this.armed)return;
   this.view(p.codigo);this.log('Gemelo','HTTP y WSS coinciden; representación estimada, no ejecución física');
   if(MOVEMENTS.has(p.codigo)||p.codigo===8){
    // Código 8 es una pulsación registrada, no /demos/ejecutar. Vista acotada.
    this.timer=setTimeout(()=>void this.stop('Duración de representación en banco cumplida'),p.codigo===8?1500:p.duracion_ms);
   }else{this.active=null;}
  }catch(e){if(ticket===this.seq){this.log('Banco',e.message);this.stopUncertain=true;await this.stop('Fallo de comunicación · banco bloqueado');}}
  finally{if(ticket===this.seq){this.busy=false;this.paint();}}
 }
 stop(reason='DETENER directo'){
  if(this.stopTask)return this.stopTask;
  const task=Promise.resolve().then(()=>this.performStop(reason));
  this.stopTask=task;
  const clear=()=>{if(this.stopTask===task){this.stopTask=null;this.paint();}};
  void task.then(clear,clear);
  return task;
 }
 async performStop(reason){
  if(this.stopInFlight){this.view(13);return;}
  const wasBench=this.mode==='bench'&&(this.armed||this.active?.mode==='bench');
  // Un POST previo sin respuesta puede haberse aplicado después del STOP.
  const uncertain=this.stopUncertain||Boolean(this.pending&&!this.pending.httpDone);
  const epoch=this.disarmEpoch;
  ++this.seq;clearTimeout(this.timer);this.cancelPending('Cancelado por STOP');this.invalidate();this.active=null;this.view(13);this.log('STOP',reason);
  if(!wasBench){this.busy=false;this.paint();return;}
  this.armed=false;this.stopUncertain=true;this.stopInFlight=true;this.busy=true;this.paint();
  try{
   await this.transaction(13);
   if(uncertain){this.benchReady=false;this.log('Advertencia','STOP registrado, pero una orden previa quedó incierta. No rearmar; verificar estado y eventos.');}
   else{this.stopUncertain=false;this.benchReady=epoch===this.disarmEpoch;this.log('Banco','STOP aceptado por HTTP y observado en WSS. Banco desarmado; puedes habilitarlo otra vez.');}
  }catch(e){this.benchReady=false;this.log('STOP incierto',e.message+' · no rearmar');}
  finally{this.stopInFlight=false;this.busy=false;this.paint();}
 }
 async disarm(reason){++this.disarmEpoch;this.benchReady=false;await this.stop(reason);this.armed=false;this.benchReady=false;this.paint();}
 event(data){
  if(Number(data?.id_vehiculo)!==CONFIG.vehicle||data?.tipo!=='movimiento_individual')return;
  const m=data.movimiento||{},op=this.pending,t=Date.parse(data.fecha_hora||'');
  const match=op&&!op.seen&&m.persistido===true&&Number(m.id_vehiculo)===CONFIG.vehicle&&m.origen===this.origin&&Number(m.codigo)===op.code&&Number(m.id_comando)===op.id&&Number.isFinite(t)&&t>=op.at-1000&&Math.abs(Date.now()-t)<15000;
  this.log('WSS',`${m.comando??'Desconocido'} · ${match?'coincidencia probable (sin ID único)':'evento recibido; no confirma ejecución'}`);
  if(match){op.seen=true;op.resolve(data);}
  // No reproducir eventos externos, iniciales, duplicados ni órdenes antiguas.
 }
}
