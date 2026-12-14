import {validateSequence} from './demo-almacenada.mjs';

// Observador de solo lectura: no posee token, cliente REST de escritura ni socket.
export class DemoWssObserver {
 constructor({available,load,catalog,send,stop,status=()=>{},changed=()=>{},now=()=>Date.now(),schedule=(f,ms)=>globalThis.setTimeout(f,ms),unschedule=id=>globalThis.clearTimeout(id)}) {
  Object.assign(this,{available,load,catalog,send,stop,status,changed,now,schedule,unschedule});this.state='idle';this.generation=0;
 }
 get busy(){return this.state!=='idle';}
 clearTimers(){for(const key of ['deadline','pause']){if(this[key]!==undefined){try{this.unschedule(this[key]);}catch{}this[key]=undefined;}}}
 watchdog(ms){if(this.deadline!==undefined)this.unschedule(this.deadline);const g=this.generation;this.deadline=this.schedule(()=>{if(g===this.generation&&this.busy)this.cancel('WSS: tiempo de espera agotado; solo visor detenido');},ms);}
 async arm(id){
  if(this.busy||!this.available()||!Number.isSafeInteger(id)||id<1)return false;
  const g=++this.generation;this.state='loading';this.id=id;
  try{this.changed();this.status('WSS: consultando secuencia…');const rows=await this.load(id);if(g!==this.generation)return false;if(!this.available())throw Error('Visor no disponible');this.steps=validateSequence(rows,this.catalog());this.index=0;this.since=this.now();this.last=-Infinity;this.state='waiting';this.watchdog(60000);this.status('WSS: esperando inicio nuevo de DEMO '+id+' (60 s)');this.changed();return true;}catch(e){if(g===this.generation)this.cancel('WSS: '+e.message);return false;}
 }
 event(d){
  if(!this.busy||this.state==='loading'||d?.id_vehiculo!==1)return;
  if(!this.available()){this.cancel('WSS: observación interrumpida');return;}
  if(d.tipo==='movimiento_individual'&&this.state==='running'){this.cancel('WSS: orden externa durante DEMO; solo visor detenido');return;}
  if(!['demo_iniciado','demo_movimiento','demo_finalizado','demo_cancelado','demo_error'].includes(d.tipo))return;
  if(d.id_demo!==this.id){if(this.state==='running')this.cancel('WSS: otra DEMO; solo visor detenido');return;}
  const t=Date.parse(d.fecha_hora||'');const now=this.now();
  if(!Number.isFinite(t)||t<this.since||t>now+2000||now-t>3000){if(this.state==='running')this.cancel('WSS: evento fuera de vigencia');return;}
  // No ID único: no se puede demostrar correlación exacta; un duplicado idéntico se ignora.
  if(t===this.last){if(this.lastEvent===JSON.stringify(d))return;this.cancel('WSS: marca de tiempo ambigua');return;}
  if(t<this.last){this.cancel('WSS: evento fuera de orden');return;}
  try{
   if(this.state==='waiting'){
    if(d.tipo!=='demo_iniciado')return;
    this.state='running';this.last=t;this.lastEvent=JSON.stringify(d);this.watchdog(5000);this.status('WSS: inicio observado · correlación probable');return;
   }
   if(d.tipo==='demo_iniciado'){this.cancel('WSS: inicio duplicado o ambiguo');return;}
   this.last=t;this.lastEvent=JSON.stringify(d);
   if(d.tipo==='demo_cancelado'||d.tipo==='demo_error'){this.cancel('WSS: '+d.tipo+' · parada física no verificada');return;}
   if(d.tipo==='demo_finalizado'){this.cancel(this.index===this.steps.length?'WSS: DEMO finalizada · pose estimada':'WSS: finalización con pasos faltantes');return;}
   const s=this.steps[this.index],m=d.movimiento;
   if(!s||d.orden!==s.orden||d.duracion_ms!==s.duracion_ms||d.pausa_ms!==s.pausa_ms||m?.id_vehiculo!==1||m.id_comando!==s.id_comando||m.codigo!==s.codigo||m.persistido!==true||m.origen!=='DEMO'){this.cancel('WSS: paso no coincide con secuencia validada');return;}
   this.clearTimers();this.index++;
   if(!this.send('demo-step',{code:s.codigo,duration:s.duracion_ms}))throw Error('Visor no disponible');
   this.status(`WSS · Paso ${this.index}/${this.steps.length} · código ${s.codigo}${s.codigo===8?' · pulso interno no representado':''}`);
   const g=this.generation,i=this.index;
   this.pause=this.schedule(()=>{if(g!==this.generation||i!==this.index||this.state!=='running')return;try{if(!this.available()||!this.send('demo-pause',13))this.cancel('WSS: visor no disponible');}catch(e){this.cancel('WSS: '+e.message);}},s.duracion_ms);
   this.watchdog(s.duracion_ms+s.pausa_ms+5000);
  }catch(e){this.cancel('WSS: '+e.message);}
 }
 cancel(reason='WSS: observación cancelada; no cancela AWS'){
  if(!this.busy)return;this.generation++;this.state='idle';this.clearTimers();this.steps=null;this.lastEvent=null;
  try{if(this.stop()===false)reason+=' · visor no disponible';}catch{reason+=' · error al detener visor';}
  try{this.status(reason);}finally{this.changed();}
 }
}
