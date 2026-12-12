// ARMO Fase 1. Banco matemático exclusivamente offline.
// La relación angular entre brazos no está medida. La trayectoria de prueba NO
// es el recorrido real de los comandos 9 y 10. No usar para autorizar hardware.
import {neutral, checkSyntheticTransition} from './pose-guard.js';
const fixtureAmplitude = .04;
export function syntheticArmPose(phase) {
  if (!Number.isFinite(phase) || Math.abs(phase)>1) throw Error('Fase sintética inválida');
  return {...neutral(), boom: fixtureAmplitude*phase, stick: -fixtureAmplitude*phase, bucket:0};
}
export function stepSyntheticArms(cfg, phase, command, increment) {
  const from=syntheticArmPose(phase);
  const result=(accepted,p,reason=null)=>({accepted,phase:p,pose:syntheticArmPose(p),reason,scope:'SOLO BANCO SINTÉTICO',realAuthorized:false});
  if(command===13) return result(true,phase,'STOP: conserva la pose');
  if(command!==9 && command!==10) return result(false,phase,'Comando fuera del banco de brazos');
  if(!Number.isFinite(increment)||increment<0||increment>1) return result(false,phase,'Incremento de prueba inválido');
  // Sentidos arbitrarios de prueba; no representan signos físicos confirmados.
  const next=Math.max(-1,Math.min(1,phase+(command===9?increment:-increment)));
  const check=checkSyntheticTransition(cfg,from,syntheticArmPose(next));
  return check.accepted?result(true,next):result(false,phase,check.reason);
}
