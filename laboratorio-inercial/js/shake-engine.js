import {CONFIG} from './config.js';
// Primer impulso y frenado contrario. Una sola detección por ciclo.
export class ShakeEngine{
 constructor(){this.reset();}
 reset(){this.phase=null;this.lockUntil=0;this.quiet=false;this.last=-Infinity;this.quietSince=null;this.status='Esperando reposo';}
 read(z,t,threshold=CONFIG.shake){
  if(!Number.isFinite(z)||!Number.isFinite(t)||t<=this.last)return {code:13,busy:false};
  this.last=t;
  if(t<this.lockUntil)return {code:13,busy:true};
  if(this.phase){
   const elapsed=t-this.phase.t;
   if(elapsed>CONFIG.maxShake){this.phase=null;this.lockUntil=t+CONFIG.cooldown;this.quiet=false;this.quietSince=null;this.status='Impulso sin frenado válido';return {code:13,busy:true};}
   if(elapsed>=CONFIG.minShake&&z*this.phase.sign<=-threshold*.45){const code=this.phase.sign>0?10:9;this.phase=null;this.lockUntil=t+CONFIG.cooldown;this.quiet=false;this.quietSince=null;this.status=code===10?'Sacudida arriba reconocida':'Sacudida abajo reconocida';return {code,busy:true};}
   return {code:13,busy:true};
  }
  if(Math.abs(z)<threshold*.35){this.quietSince??=t;if(t-this.quietSince>=120){this.quiet=true;this.status='Listo: sube o baja el teléfono';}}
  else this.quietSince=null;
  if(this.quiet&&Math.abs(z)>=threshold){this.phase={sign:Math.sign(z),t};this.quiet=false;this.status=this.phase.sign>0?'Impulso arriba: esperando frenado':'Impulso abajo: esperando frenado';return {code:13,busy:true};}
  return {code:13,busy:false};
 }
}
