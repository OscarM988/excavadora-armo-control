import {makeSensorBridge} from '../../js/sensor-bridge-53.js';
const sensorBridge=makeSensorBridge('imu');
import {CONFIG,COMMANDS} from './config.js?v=52b';
import {OrientationEngine,screenAngles,worldVertical,finite} from './orientation-engine.js';
import {ShakeEngine} from './shake-engine.js?v=52b';
import {SensorManager,screenAngle} from './sensor-manager.js';
import {Controller} from './command-controller.js';
import {ApiClient} from './api-client.js';
import {Observer} from './ws-client.js';
const $=id=>document.getElementById(id),say=(id,s)=>$(id).textContent=s;
const log=s=>{const d=document.createElement('div');d.textContent=new Date().toLocaleTimeString()+' · '+s;$('log').prepend(d);while($('log').children.length>60)$('log').lastChild.remove();};
const indicator=(id,s,ok=false)=>{say(id,s);$(id).className=ok?'ok':'bad';};
const orient=new OrientationEngine(),shake=new ShakeEngine(),api=new ApiClient();
let peakUp=0,peakDown=0,lastOrientation=null;
let lastCode=13,raw=null,angles=null,acc=null,ot=-Infinity,mt=-Infinity,screen=0,sim=false,calibrated=false,healthOK=false,rdOK=false,shakeBusy=false,shakePulse=false,quietAt=0,holdId=null,holdingKey=false,starting=false;
const controller=new Controller((code,reason)=>{sensorBridge.report(code);say('command',code+' · '+COMMANDS[code]);if(code!==13)lastCode=code;log(reason+' · '+COMMANDS[code]);});
function stop(reason){controller.stop(reason);shake.reset();shakeBusy=false;shakePulse=false;holdId=null;holdingKey=false;$('hold').setAttribute('aria-pressed','false');say('gesture','DETENER · '+reason);}
function invalidate(reason){stop(reason);orient.reset();calibrated=false;raw=angles=acc=null;ot=mt=-Infinity;quietAt=0;lastOrientation=null;say('sensorStatus',reason);}
function limits(){return [Math.max(10,Math.min(35,Number($('tilt').value)||10)),Math.max(15,Math.min(45,Number($('yaw').value)||15))];}
function fresh(t){return angles&&t-ot<=CONFIG.lost;}
function render(){for(const k of ['alpha','beta','gamma'])say(k,Number.isFinite(raw?.[k])?raw[k].toFixed(1):'—');for(const k of ['x','y','z'])say('a'+k,Number.isFinite(acc?.[k])?acc[k].toFixed(2):'—');const z=worldVertical(raw,acc);say('vertical',z===null?'—':z.toFixed(2));$('phone').setAttribute('transform','translate(130 115) rotate('+Math.max(-45,Math.min(45,angles?.gamma??0))+')');}
function onOrientation(o,t){if(!finite(o.alpha,o.beta,o.gamma)){angles=null;stop('Orientación sin datos');return;}const next=sim?0:screenAngle();if(next!==screen){invalidate('Pantalla girada; recalibra');screen=next;}raw=o;angles=screenAngles(o,screen);ot=t;if(!angles){stop('Teléfono fuera del rango; coloca pantalla hacia arriba');return;}if(!calibrated)say('sensorStatus','Orientación recibida · calibra neutral');}
function onMotion(a,t){
 acc=a&&finite(a.x,a.y,a.z)?a:null;mt=t;
 if(!acc){say('shakeState','Aceleración sin gravedad no disponible');if(shakeBusy)stop('Aceleración perdida');shake.reset();shakeBusy=false;return;}
 const z=worldVertical(raw,acc);if(z===null||!fresh(t))return;
 if(!controller.held||!calibrated){shake.reset();say('shakeState','Mantén pulsado el botón en neutral para detectar la pala');return;}
 if($('sensorMode').value==='tilt'){shake.reset();say('shakeState','Sacudidas desactivadas en este modo');return;}
 peakUp=Math.max(peakUp,z);peakDown=Math.min(peakDown,z);say('peakUp',peakUp.toFixed(2));say('peakDown',peakDown.toFixed(2));
 const threshold=Math.max(2,Math.min(12,Number($('shake').value)||2.5));
 if(!shakeBusy&&(!lastOrientation?.neutral||controller.active!==13||controller.needNeutral)){
   shake.reset();say('shakeState','Regresa a la posición neutral e inmóvil');return;
 }
 // Una inclinación importante durante una sacudida cancela la detección.
 if(shakeBusy&&shake.phase&&!lastOrientation?.neutral){stop('Inclinación durante sacudida; vuelve a habilitar');say('shakeResult','Sacudida cancelada por inclinación');return;}
 const q=shake.read(z,t,threshold);
 if(q.busy&&!shakeBusy){controller.clear('Reconociendo sacudida',t);shakePulse=!controller.needNeutral;controller.needNeutral=true;}
 shakeBusy=q.busy;say('shakeState',shake.status);
 if(q.code!==13&&shakePulse){controller.needNeutral=false;const ok=controller.pulse(q.code,t);controller.needNeutral=true;shakePulse=false;if(ok)say('shakeResult','Última sacudida: '+COMMANDS[q.code]);}
 if(!q.busy)shakePulse=false;
}
const manager=new SensorManager(onOrientation,onMotion,()=>{if(!sim){screen=screenAngle();invalidate('Pantalla girada; recalibra');}});
function tick(){const t=performance.now();if(sim){onOrientation({alpha:Number($('sa').value),beta:Number($('sb').value),gamma:Number($('sg').value)},t);onMotion({x:0,y:0,z:Number($('sz').value)},t);}render();controller.tick(t);if(!fresh(t)){if(controller.held)stop('Datos de orientación atrasados');quietAt=0;return;}if(t-mt>CONFIG.lost&&shakeBusy){stop('Datos de aceleración atrasados');}if(!calibrated)return;const g=orient.read(angles,...limits());lastOrientation=g;say('gesture',shakeBusy?'Sacudida · orientación suspendida':g.conflict?'Conflicto · DETENER':g.neutral?'Neutral':COMMANDS[g.code]);if(g.neutral&&!shakeBusy){quietAt=quietAt||t;}else quietAt=0;if(!shakeBusy){if($('sensorMode').value==='pala'&&!g.neutral){controller.clear('Vuelve a neutral para la pala',t);controller.needNeutral=true;}else controller.update(g,t);}if(!sim)say('sensorStatus',acc&&t-mt<=CONFIG.lost?'Sensores activos · calibrado':'Orientación activa · sacudidas no disponibles');}
$('start').onclick=async()=>{if(starting)return;starting=true;$('start').disabled=true;try{if(sim){$('sim').checked=false;setSim(false);}screen=screenAngle();invalidate('Solicitando permisos');await manager.start();if(manager.active)say('sensorStatus','Esperando datos del teléfono…');}catch(e){say('sensorStatus',e.message);log(e.message);}finally{starting=false;$('start').disabled=false;}};
function end(reason){manager.stop();sim=false;$('sim').checked=false;$('sliders').hidden=true;invalidate(reason);}
$('end').onclick=()=>end('Sensores desactivados');
function setSim(v){manager.stop();invalidate(v?'Simulador activo · calibra neutral':'Sensores desactivados');sim=v;screen=0;$('sliders').hidden=!v;}
$('sim').onchange=()=>setSim($('sim').checked);
$('zero').onclick=()=>{for(const id of ['sa','sb','sg','sz'])$(id).value=0;};
$('cal').onclick=()=>{stop('Calibración');if(!fresh(performance.now())){say('sensorStatus','Activa sensores o simulador primero');return;}if(acc&&Math.hypot(acc.x,acc.y,acc.z)>2){say('sensorStatus','Mantén el teléfono inmóvil');return;}calibrated=orient.calibrate(angles);quietAt=0;say('sensorStatus',calibrated?'Neutral calibrado ✓':'Calibración fallida');log(calibrated?'Neutral calibrado':'Calibración fallida');};
function begin(){const t=performance.now();if(controller.held)return false;if(!calibrated||!fresh(t)||!quietAt||t-quietAt<250||shakeBusy){log('Calibra y mantén neutral antes de habilitar');return false;}if(api.token&&(!healthOK||!rdOK||!ws.ready)){log('Consulta API/WSS no disponible; cierra sesión para simulación independiente');return false;}controller.hold(true,t);peakUp=peakDown=0;say('peakUp','0.00');say('peakDown','0.00');$('hold').setAttribute('aria-pressed','true');log('Habilitación mantenida local');return true;}
$('hold').addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary)return;e.preventDefault();if(begin()){holdId=e.pointerId;$('hold').setPointerCapture(e.pointerId);}});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])$('hold').addEventListener(ev,e=>{if(e.pointerId===holdId)stop('Habilitación liberada');});
$('hold').addEventListener('keydown',e=>{if(![' ','Enter'].includes(e.key))return;e.preventDefault();if(!e.repeat&&begin())holdingKey=true;});
window.addEventListener('keyup',e=>{if(holdingKey&&[' ','Enter'].includes(e.key)){e.preventDefault();stop('Tecla liberada');}});
$('stop').onclick=()=>stop('Botón DETENER');
document.querySelectorAll('[data-code]').forEach(b=>b.onclick=()=>{stop('Extra local');lastCode=Number(b.dataset.code);say('command',lastCode+' · '+COMMANDS[lastCode]+' · selección local');log('Extra seleccionado, sin ejecución: '+COMMANDS[lastCode]);});
for(const id of ['tilt','yaw','shake','sensorMode'])$(id).onchange=()=>stop('Umbral modificado');
window.addEventListener('blur',()=>stop('Ventana sin foco'));document.addEventListener('visibilitychange',()=>{if(document.hidden)end('Página oculta');});window.addEventListener('pagehide',()=>{end('Página cerrada');ws.close();api.clear();});window.addEventListener('offline',()=>{stop('Sin conexión');healthOK=rdOK=false;indicator('api','Sin conexión');indicator('rds','Sin verificar');buttons();});document.addEventListener('keydown',e=>{if(e.key==='Escape')stop('Escape');});
function buttons(){$('validate').disabled=!(api.token&&healthOK&&rdOK&&ws.ready);}
const ws=new Observer((s,ok)=>{indicator('ws',s,ok);if(!ok&&controller.held&&api.token)stop('WSS no disponible');buttons();},d=>say('event',String(d.estado?.comando??'Estado recibido')+' · '+new Date().toLocaleTimeString()));
$('login').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;stop('Inicio de sesión');ws.close();api.clear();rdOK=false;try{const pending=api.login($('email').value.trim(),$('password').value);$('password').value='';await pending;rdOK=true;indicator('rds','Consulta correcta',true);say('session','Comprador autenticado · vehículo 1');ws.start(api);log('Catálogo autorizado recuperado');}catch(e){say('session',e.message);indicator('rds','Sin verificar');}finally{b.disabled=false;buttons();}};
$('logout').onclick=()=>{stop('Sesión cerrada');ws.close();api.clear();rdOK=false;indicator('rds','Sin verificar');say('session','Sin sesión');buttons();};
$('validate').onclick=async()=>{if(!api.token||!healthOK||!rdOK||!ws.ready)return;const code=lastCode;try{const d=await api.validate(code);say('http','Autorizado · '+d.comando+' · ejecutado: false');log('Validación HTTP sin movimiento');}catch(e){stop('Error HTTP');say('http',e.message);}};
async function health(){try{const d=await api.health();healthOK=d.estado==='activo';indicator('api',healthOK?'Disponible':'Sin verificar',healthOK);}catch{healthOK=false;indicator('api','Sin verificar');if(api.token)stop('API no disponible');}buttons();}void health();setInterval(health,30000);setInterval(()=>{tick();if(api.token&&Date.now()>=api.expires)$('logout').click();},50);
