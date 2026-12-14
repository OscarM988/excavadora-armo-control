const phrases = new Map([
 [1,['ejecutar demo principal','ejecuta demo principal','ejecutar la demo principal']],
 [3,['ejecutar demo de prueba de movimientos','ejecutar demo prueba movimientos','ejecutar la demo de prueba de movimientos']],
 [4,['ejecutar excavacion armo','ejecuta excavacion armo','ejecutar la demo excavacion armo']]
]);
const names = new Map([[1,'demo principal'],[3,'demo prueba movimientos'],[4,'excavacion_armo']]);
export const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/^[¡!.]+|[¡!.]+$/g,'').trim().replace(/\s+/g,' ');
export function validateDemoProposal(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).sort().join(',')!=='accion,id_demo,tipo,transcripcion,valido'||p.tipo!=='demo_almacenada'||typeof p.valido!=='boolean'||typeof p.transcripcion!=='string'||p.transcripcion.length>300)throw Error('Contrato DEMO inválido');
 const s=normalize(p.transcripcion);
 if(!p.valido){if(p.accion!==null||p.id_demo!==null)throw Error('Rechazo contiene una acción');}
 else if(p.accion==='cancelar'){if(p.id_demo!==null||!['cancelar demo','cancelar la demo','cancela la demo'].includes(s))throw Error('Cancelación no válida');}
 else if(p.accion!=='ejecutar'||!Number.isSafeInteger(p.id_demo)||!phrases.get(p.id_demo)?.includes(s))throw Error('Frase o ID DEMO no permitido');
 return Object.freeze({...p});
}
export function resolveDemo(id,rows,vehicle=1){
 if(!Number.isSafeInteger(id)||!names.has(id)||!Array.isArray(rows))throw Error('Catálogo DEMO no disponible');
 const matches=rows.filter(d=>Number(d?.id_demo)===id);
 if(matches.length!==1)throw Error('DEMO inexistente o ambigua');
 const d=matches[0];
 if(Number(d.activo)!==1||Number(d.id_vehiculo)!==vehicle||typeof d.nombre!=='string'||normalize(d.nombre)!==names.get(id))throw Error('DEMO inactiva, nombre cambiado o vehículo incorrecto');
 return Object.freeze({id_demo:id,nombre:d.nombre});
}
export function mayHandoff({until,now,session,currentSession,available,destination}){
 return Number.isFinite(until)&&Number.isFinite(now)&&now<until&&typeof session==='string'&&session.length>0&&session===currentSession&&available===true&&['demo-virtual','demo-bank'].includes(destination);
}
