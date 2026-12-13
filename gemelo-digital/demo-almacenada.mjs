const MOVES = new Set([1,2,3,4,9,10,11,12]);
export function validateSequence(rows, catalog) {
 if (!Array.isArray(rows)||!rows.length||rows.length>100||!Array.isArray(catalog)) throw Error('Secuencia vacía o fuera de límites');
 const seen=new Set(); let total=0;
 const steps=rows.map(r=>{
  const {orden,codigo,id_comando,duracion_ms,pausa_ms}=r;
  if (![orden,codigo,id_comando,duracion_ms,pausa_ms].every(Number.isSafeInteger)||orden<1||seen.has(orden)||codigo<1||codigo>13||id_comando<1||duracion_ms<1||duracion_ms>10000||pausa_ms<0||pausa_ms>10000) throw Error('Paso inválido');
  if (MOVES.has(codigo)&&duracion_ms>2000) throw Error('Movimiento superior al límite virtual actual de 2000 ms');
  const matches=catalog.filter(c=>Number(c.id_vehiculo)===1&&Number(c.activo)===1&&Number(c.id_comando)===id_comando&&Number(c.codigo)===codigo);
  if(matches.length!==1)throw Error('Comando no coincide con el catálogo activo');
  seen.add(orden);total+=duracion_ms+pausa_ms;
  return Object.freeze({orden,codigo,id_comando,duracion_ms,pausa_ms});
 }).sort((a,b)=>a.orden-b.orden);
 if(total>60000)throw Error('Secuencia superior al límite virtual de 60 s');
 return Object.freeze(steps);
}
export class StoredDemo {
 constructor({available,load,catalog,send,stop,changed=()=>{},status=()=>{},schedule=setTimeout,unschedule=clearTimeout}){Object.assign(this,{available,load,catalog,send,stop,changed,status,schedule,unschedule});this.busy=false;this.generation=0;}
 async start(id){
  if(this.busy||!this.available()||!Number.isSafeInteger(id)||id<1)return false;
  const gen=++this.generation;this.busy=true;this.status('Consultando secuencia…');this.changed();
  try{const rows=await this.load(id);if(gen!==this.generation)return false;if(!this.available())throw Error('Visor no disponible');const steps=validateSequence(rows,this.catalog());this.steps=steps;this.index=0;this.next(gen);return this.busy;}
  catch(e){if(gen===this.generation)this.cancel('DEMO virtual: '+e.message);return false;}
 }
 next(gen){
  if(gen!==this.generation||!this.busy)return;
  if(!this.available()){this.cancel('DEMO virtual interrumpida');return;}
  const s=this.steps[this.index++];if(!s){this.cancel('DEMO virtual terminada');return;}
  this.status(`Paso ${s.orden}/${this.steps.length} · código ${s.codigo}${s.codigo===8?' · pulso interno no representado':''}`);
  if(!this.send('demo-step',{code:s.codigo,duration:s.duracion_ms})){this.cancel('Visor no disponible');return;}
  this.timer=this.schedule(()=>{
   if(gen!==this.generation||!this.busy)return;
   if(!this.available()||!this.send('demo-pause',13)){this.cancel('DEMO virtual interrumpida');return;}
   this.timer=this.schedule(()=>this.next(gen),s.pausa_ms);
  },s.duracion_ms);
 }
 cancel(reason='DEMO virtual cancelada'){
  if(!this.busy)return;
  ++this.generation;this.unschedule(this.timer);this.busy=false;this.steps=null;this.stop();this.status(reason);this.changed();
 }
}
