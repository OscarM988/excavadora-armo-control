import {differentialStep, neutral, buildTransforms, pistonSegments} from './kinematics.js';
import {demoArmPose,checkDemoTransition,DEMO_TURRET_LIMIT,DEMO_TURRET_SPEED,DEMO_ARM_SPEED} from './demo-motion.js';
export const COMMANDS = Object.freeze({1:'AVANZAR',2:'RETROCEDER',3:'GIRAR PLATAFORMA IZQUIERDA',4:'GIRAR PLATAFORMA DERECHA',9:'EXCAVAR',10:'DESCARGAR PALA',11:'GIRAR VEHÍCULO IZQUIERDA',12:'GIRAR VEHÍCULO DERECHA',13:'DETENER'});
export const MAX_HOLD_MS=2000;
const armCommand=c=>c===9||c===10;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class Simulation {
 constructor(cfg,meshes){if(!meshes)throw Error("Falta geometría para el filtro DEMO");this.cfg=cfg;this.meshes=meshes;this.reset();}
 reset(){this.speedFactor=1;this.pose={x:0,z:0,yaw:0};this.q=neutral();this.phase=0;this.dist=[0,0];this.active=null;this.last=13;this.reason='Reposo';}
 setFast(enabled){this.speedFactor=enabled===true?1.5:1;return this.speedFactor;}
 stop(reason='STOP virtual'){this.active=null;this.last=13;this.reason=reason;}
 start(code,owner,now,duration=MAX_HOLD_MS){return this.begin(code,owner,now,duration,false);}
 startHeld(code,owner,now){return this.begin(code,owner,now,MAX_HOLD_MS,armCommand(code));}
 begin(code,owner,now,duration,held){if(!Number.isFinite(now)||!Number.isFinite(duration)||duration<=0||!Object.hasOwn(COMMANDS,code)||code===13){this.stop('Orden rechazada / STOP');return false;} if(this.active?.owner===owner&&this.active.code===code)return false;this.stop('Cambio de entrada');let direction=code===9?1:-1;if(armCommand(code)&&((this.phase>=1&&direction>0)||(this.phase<=-1&&direction<0)))direction=-direction;this.active={code,owner,until:now+Math.min(duration,MAX_HOLD_MS),held,lastTime:now,direction};this.last=code;this.reason='Movimiento virtual';return true;}
 release(owner){if(this.active?.owner===owner)this.stop();}
 step(now,dt){if(!this.active)return;if(!Number.isFinite(now)||!Number.isFinite(dt)||dt<0||now<this.active.lastTime||(!this.active.held&&now>=this.active.until)||(this.active.held&&now-this.active.lastTime>1000)){this.stop('Duración agotada / reloj inválido');return;}this.active.lastTime=now;const h=Math.min(dt,.05);if(!h)return;const c=this.active.code;
  if([1,2,11,12].includes(c)){const speed=.055*this.speedFactor;const [l,r]=c===1?[speed,speed]:c===2?[-speed,-speed]:c===11?[-speed,speed]:[speed,-speed];const p=differentialStep(this.pose,l,r,this.cfg.track.centerSpacingMm*.001,h,.05);if(Math.hypot(p.x,p.z)>.55){this.stop('Límite de escenario virtual');return;}this.pose={x:p.x,z:p.z,yaw:p.yaw};this.dist[0]+=p.leftDistance;this.dist[1]+=p.rightDistance;return;}
  let q={...this.q},phase=this.phase;
  if(armCommand(c)){
   // Advance towards one endpoint, then reverse on the next frame. No wrap or teleport.
   phase=clamp(phase+this.active.direction*h*DEMO_ARM_SPEED*this.speedFactor,-1,1);q=demoArmPose(phase,this.q.turret);
  }else{q.turret=clamp(q.turret+(c===3?1:-1)*h*DEMO_TURRET_SPEED*this.speedFactor,-DEMO_TURRET_LIMIT,DEMO_TURRET_LIMIT);}
  const check=checkDemoTransition(this.cfg,this.meshes,this.q,q);if(!check.ok){this.stop('Protección geométrica: '+check.reason);return;}if(Object.keys(q).every(k=>q[k]===this.q[k])){this.stop('Límite virtual alcanzado');return;}this.q=q;this.phase=phase;if(armCommand(c)&&(phase===1||phase===-1)){this.active.direction=phase===1?-1:1;this.reason=phase===1?'Ciclo virtual: extendiendo':'Ciclo virtual: contrayendo';}
 }
 segments(){return pistonSegments(this.cfg,buildTransforms(this.cfg,this.q));}
}
