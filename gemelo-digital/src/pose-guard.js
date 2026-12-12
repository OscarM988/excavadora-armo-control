// Banco sintético Fase 1. NO autoriza hardware, no usa red y no valida límites reales.
import {neutral, safePose} from './kinematics.js';
const keys=['turret','boom','stick','bucket'];
const MAX_STEP=.002; // radianes: resolución de muestreo de prueba, no límite físico
const FIXTURE=.04; // rango artificial heredado de las pruebas V1
function validate(q){
  if (!q || typeof q !== 'object' || Object.keys(q).length !== keys.length || keys.some(k=>!Object.hasOwn(q,k)||!Number.isFinite(q[k]))) throw Error('Pose inválida');
  if(q.bucket!==0) throw Error('Cucharón bloqueado: acoplamiento no validado');
  if(keys.some(k=>Math.abs(q[k])>FIXTURE)) throw Error('Fuera del rango sintético de prueba');
}
export function checkSyntheticTransition(cfg,from,to){
  const reject=(reason,samples=0)=>({accepted:false,pose:{...from},reason,samples,scope:'solo prueba sintética'});
  try{validate(from);validate(to);}catch(e){return reject(e.message);}
  const fixture=structuredClone(cfg);
  fixture.joints.forEach(j=>j.limitsRad=j.node==='bucket'?[0,0]:[-FIXTURE,FIXTURE]);
  const steps=Math.max(1,Math.ceil(Math.max(...keys.map(k=>Math.abs(to[k]-from[k])))/MAX_STEP));
  for(let i=0;i<=steps;i++){
    const q=Object.fromEntries(keys.map(k=>[k,from[k]+(to[k]-from[k])*i/steps]));
    try{safePose(fixture,q);}catch(e){return reject(e.message,i+1);}
  }
  return {accepted:true,pose:{...to},reason:null,samples:steps+1,scope:'solo prueba sintética; muestreo AABB, no certificación'};
}
export {neutral};
