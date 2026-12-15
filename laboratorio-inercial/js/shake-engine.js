import {CONFIG} from './config.js';
// Primer impulso y frenado contrario: nunca contabilizar ambos como dos gestos.
export class ShakeEngine{
 constructor(){this.reset();}
 reset(){this.phase=null;this.lockUntil=0;this.quiet=true;this.last=-Infinity;}
 read(z,t,threshold=CONFIG.shake){
  if(!Number.isFinite(z)||!Number.isFinite(t)||t<=this.last)return {code:13,busy:false};
  this.last=t;
  if(t<this.lockUntil)return {code:13,busy:true};
  if(Math.abs(z)<threshold*.35)this.quiet=true;
  if(this.phase){const elapsed=t-this.phase.t;
   if(elapsed>CONFIG.maxShake){this.phase=null;this.lockUntil=t+CONFIG.cooldown;return {code:13,busy:true};}
   if(elapsed>=CONFIG.minShake&&z*this.phase.sign<=-threshold*.6){const code=this.phase.sign>0?10:9;this.phase=null;this.lockUntil=t+CONFIG.cooldown;this.quiet=false;return {code,busy:true};}
   return {code:13,busy:true};
  }
  if(this.quiet&&Math.abs(z)>=threshold){this.phase={sign:Math.sign(z),t};this.quiet=false;return {code:13,busy:true};}
  return {code:13,busy:false};
 }
}
