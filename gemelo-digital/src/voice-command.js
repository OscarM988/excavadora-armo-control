// Lista cerrada de órdenes DEMO. No interpreta frases ambiguas ni ejecuta texto libre.
const groups={1:['avanzar','adelante','avanza'],2:['retroceder','atras','retrocede'],3:['girar plataforma izquierda','plataforma izquierda','girar plataforma a la izquierda'],4:['girar plataforma derecha','plataforma derecha','girar plataforma a la derecha'],5:['musica','cambiar musica'],6:['velocidad','cambiar velocidad'],7:['luces','cambiar luces','luz led'],8:['demo','ejecutar demo'],9:['excavar','excava','contraer brazos'],10:['descargar pala','descargar la pala','extender brazos'],11:['girar vehiculo izquierda','girar vehiculo a la izquierda','vehiculo izquierda'],12:['girar vehiculo derecha','girar vehiculo a la derecha','vehiculo derecha'],13:['detener','stop','alto','parar','detente']};
export const VOICE_LABELS=Object.freeze({1:'AVANZAR',2:'RETROCEDER',3:'GIRAR PLATAFORMA IZQUIERDA',4:'GIRAR PLATAFORMA DERECHA',5:'ACTIVAR MÚSICA',6:'CAMBIAR VELOCIDAD',7:'ALTERNAR LUCES',8:'EJECUTAR DEMO',9:'EXCAVAR',10:'DESCARGAR PALA',11:'GIRAR VEHÍCULO IZQUIERDA',12:'GIRAR VEHÍCULO DERECHA',13:'DETENER'});
const lookup=new Map(Object.entries(groups).flatMap(([code,names])=>names.map(n=>[n,Number(code)])));
export function parseVoice(text){if(typeof text!=='string'||text.length>160)return null;const normalized=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[.!?¡¿]+$/g,'').trim().replace(/\s+/g,' ');return lookup.get(normalized)??null;}
export const VOICE_DURATION_MS=1500, CONFIRM_WINDOW_MS=10000;
export class VoiceGate{
 constructor(){this.clear();}
 clear(){this.pending=null;}
 propose(text,now){this.clear();const code=parseVoice(text);if(code===null||!Number.isFinite(now))return null;if(code!==13)this.pending=Object.freeze({code,created:now,expires:now+CONFIRM_WINDOW_MS});return code;}
 consume(now){const p=this.pending;this.clear();return p&&Number.isFinite(now)&&now>=p.created&&now<p.expires?p.code:null;}
}
