// Banco de comunicaciones: sin hardware o ESP8266 sombra declarado, sin actuadores ni registros conectados.
// No controla actuadores directamente, no reintenta iniciar una DEMO.
const terminal = new Set(['sin_ejecucion','finalizado','cancelado','error']);
export class DemoBank {
 constructor({available,observer,getState,execute,cancelRemote,sendStop,viewStop,changed=()=>{},status=()=>{},now=()=>Date.now(),delay=ms=>new Promise(r=>globalThis.setTimeout(r,ms)),schedule=(f,ms)=>globalThis.setTimeout(f,ms),unschedule=id=>globalThis.clearTimeout(id)}) {
  Object.assign(this,{available,observer,getState,execute,cancelRemote,sendStop,viewStop,changed,status,now,delay,schedule,unschedule});this.run=null;this.uncertain=false;
 }
 get busy(){return Boolean(this.run);}
 get blocked(){return this.busy||this.uncertain;}
 say(s){this.status(s);}
 async state(){const d=await this.getState();if(d?.id_vehiculo!==1||typeof d.estado!=='string')throw Error('Estado AWS no válido');return d.estado;}
 event(d){const w=this.waiter,m=d?.movimiento;if(!w||d.tipo!=='movimiento_individual'||d.id_vehiculo!==1||m?.id_vehiculo!==1||m.codigo!==13||m.id_comando!==w.id||m.origen!=='CONTROL_WEB'||m.persistido!==true)return;const t=Date.parse(d.fecha_hora||'');if(Number.isFinite(t)&&t>=w.since&&Math.abs(this.now()-t)<=3000)w.resolve(true);}
 async stopConfirmed(r){
  let resolve;const seen=new Promise(f=>resolve=f);const waiter={id:r.stopId,since:this.now(),resolve};this.waiter=waiter;
  const timer=this.schedule(()=>resolve(false),10000);
  try{const d=await this.sendStop(r.stopId,r.jwt);const m=d?.movimiento||d;if(m?.id_vehiculo!==1||m.id_comando!==r.stopId||m.codigo!==13||m.persistido!==true)throw Error('DETENER HTTP no confirmado');this.say('Banco DEMO: DETENER HTTP aceptado');if(!await seen)throw Error('DETENER WSS no observado');this.say('Banco DEMO: DETENER observado en WSS (correlación probable)');}
  finally{this.unschedule(timer);if(this.waiter===waiter)this.waiter=null;resolve(false);}
 }
 async start({id,stopId,jwt,consent,mode='disconnected'}){
  if(this.blocked||consent!==true||!['disconnected','shadow'].includes(mode)||(mode==='shadow'&&![1,3,4].includes(id))||!this.available()||!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(stopId)||stopId<1||!jwt)return false;
  const r={id,stopId,jwt,mode,aborted:false,issued:false,settled:false,accepted:false,completed:false,finishing:false,preparing:true};this.run=r;this.changed();
  try{
   this.say('Banco DEMO: verificando que AWS esté libre');if(!terminal.has(await this.state()))throw Error('Otra DEMO en ejecución; no se inició ninguna');
   if(r.aborted||!this.available())throw Error('Inicio cancelado');
   r.stopAttempt=true;await this.stopConfirmed(r);r.stopVerified=true;
   if(r.aborted||!this.available())throw Error('Inicio cancelado');
   if(!await this.observer.arm(id)||r.aborted||!this.available()||this.observer.state!=='waiting')throw Error('Observador no preparado');
   r.preparing=false;r.issued=true;this.say('Banco DEMO: solicitando ejecución AWS');
   const d=await this.execute(id,jwt);
   r.settled=true;if(d?.id_vehiculo!==1||d.id_demo!==id||d.estado!=='ejecutando')throw Error('Respuesta de inicio no válida');r.accepted=true;
   this.say('Banco DEMO: inicio aceptado por HTTP; WSS es pose estimada');
   if(r.aborted||r.completed||!this.available()){if(!r.completed)r.aborted=true;await this.finish(r);}
   return !r.aborted;
  }catch(e){r.settled=true;r.preparing=false;r.aborted=true;if((r.issued&&!r.accepted)||(r.stopAttempt&&!r.stopVerified))this.uncertain=true;this.say('Banco DEMO: '+e.message);await this.finish(r);return false;}
 }
 observationEnded(reason){const r=this.run;if(!r||r.finishing||r.preparing||r.aborted)return;if(reason==='WSS: DEMO finalizada · pose estimada'){r.completed=true;if(r.settled)void this.finish(r);}else void this.cancel(reason);}
 check(){if(this.run&&!this.run.finishing&&!this.available())void this.cancel('Condiciones del banco perdidas');}
 requestCancel(r){return Promise.resolve().then(()=>this.cancelRemote(r.jwt)).then(d=>{if(d?.id_vehiculo!==1||d.estado!=='cancelando')throw Error('Respuesta de cancelación no válida');this.say('Banco DEMO: cancelación solicitada por HTTP');return true;},()=>false).catch(()=>false);}
 cancel(reason='DETENER / cancelar DEMO'){
  const r=this.run;if(!r)return Promise.resolve();
  if(r.finishing)return r.done||Promise.resolve();
  if(!r.aborted){r.aborted=true;this.say('Banco DEMO: '+reason);this.observer.cancel('WSS: visor detenido por banco');this.viewStop();}
  // Si el POST de inicio está pendiente, intentar cancelar ya, y volver a
  // comprobar/cancelar cuando se conozca el resultado. No repetir el inicio.
  if(r.issued&&!r.settled){r.earlyCancel??=this.requestCancel(r);return r.earlyCancel;}
  if(r.preparing)return Promise.resolve();
  return this.finish(r);
 }
 finish(r){if(r.finishing)return r.done||Promise.resolve();r.finishing=true;
  r.done=(async()=>{
   this.observer.cancel('WSS: visor detenido por banco');this.viewStop();
   try{
    if(r.issued){
     if(r.earlyCancel)await r.earlyCancel;
     if(!r.completed){if(!r.earlyCancel){await this.requestCancel(r);}else{try{if(!terminal.has(await this.state()))await this.requestCancel(r);}catch{await this.requestCancel(r);}}}
     // HTTP de cancelar no significa fin. Consultar estado terminal antes del STOP.
     let ended=false;for(let i=0;i<8;i++){if(terminal.has(await this.state())){ended=true;break;}await this.delay(400);}
     if(!ended)throw Error('AWS aún no confirma fin de secuencia');
     await this.stopConfirmed(r);
    }
   }catch(e){this.uncertain=true;this.say('Banco DEMO: '+e.message);}
   finally{r.jwt='';if(this.run===r)this.run=null;this.say(this.uncertain?'BANCO DEMO INCIERTO · mantener hardware desconectado; revisar AWS y WSS; no rearmar':r.issued?'Banco DEMO terminado · STOP HTTP/WSS observado; sin confirmación física':'Banco DEMO desarmado · no se inició secuencia');this.changed();}
  })();return r.done;
 }
}
