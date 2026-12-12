// Funciones exclusivamente virtuales; no hay transporte de comandos físicos.
export const DEMO_SEQUENCE=Object.freeze([[1,850],[11,600],[3,800],[9,1700],[10,1700],[4,800],[12,600],[2,850]].map(Object.freeze));
export class AutoDemo {
 constructor(sim,sequence=DEMO_SEQUENCE){this.sim=sim;this.sequence=sequence;this.running=false;this.index=0;this.end=0;this.lastTime=0;}
 start(now){if(!Number.isFinite(now)||this.running)return false;this.sim.stop('Inicio DEMO virtual');this.running=true;this.index=0;return this.next(now);}
 next(now){if(this.index>=this.sequence.length){this.cancel('DEMO terminado');return false;}const [code,duration]=this.sequence[this.index++];if(!this.sim.start(code,'auto-demo',now,duration)){this.cancel('DEMO: orden rechazada');return false;}this.end=now+duration;this.lastTime=now;return true;}
 cancel(reason='DEMO cancelado'){if(!this.running)return;this.running=false;if(this.sim.active?.owner==='auto-demo'||!this.sim.active)this.sim.stop(reason);}
 tick(now){if(!this.running)return;if(!Number.isFinite(now)||now<this.lastTime||now-this.lastTime>1000){this.cancel('DEMO detenido: reloj');return;}this.lastTime=now;if(this.sim.active&&this.sim.active.owner!=='auto-demo'){this.running=false;return;}if(!this.sim.active&&now<this.end){this.cancel('DEMO detenido: '+this.sim.reason);return;}if(now>=this.end){if(!this.sim.active&&this.sim.reason!=='Duración agotada / reloj inválido'){this.cancel('DEMO detenido: '+this.sim.reason);return;}this.next(now);}}
}
// Melodía original de señalización, no replica el audio físico.
export const NOTES=Object.freeze([523.25,659.25,783.99,659.25,587.33,698.46,783.99,0,659.25,523.25,587.33,392,523.25,0]);
export class VirtualMusic{
 constructor(){this.ctx=null;this.running=false;this.generation=0;this.voice=null;this.index=0;this.next=0;}
 async start(){const token=++this.generation;try{const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)throw Error('Audio no disponible');this.ctx??=new Audio();await this.ctx.resume();if(token!==this.generation)return false;this.running=true;this.index=0;this.next=this.ctx.currentTime;return true;}catch(e){if(token===this.generation)this.running=false;return false;}}
 stop(){this.generation++;this.running=false;if(this.voice){try{this.voice.stop();}catch{}this.voice=null;}}
 tick(){if(!this.running||this.ctx.state!=='running')return;const t=this.ctx.currentTime;if(t<this.next)return;this.next=t+.27;const f=NOTES[this.index++%NOTES.length];if(!f)return;const o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.045,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.20);o.connect(g);g.connect(this.ctx.destination);this.voice=o;o.onended=()=>{o.disconnect();g.disconnect();if(this.voice===o)this.voice=null;};o.start(t);o.stop(t+.22);}
}
