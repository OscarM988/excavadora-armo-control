import {vehicle} from './config.js';
export const directions=['AVANZAR','RETROCEDER','GIRAR_IZQUIERDA','GIRAR_DERECHA'];
export function activeRows(data,key) {
  // PowerShell 5.1 puede envolver una lista al serializarla.
  const rows=Array.isArray(data)?data:data?.value;
  if (!Array.isArray(rows)) throw new Error('Lista inválida.');
  const seen=new Set();
  return rows.filter(r=>r?.id_vehiculo===vehicle && (r.activo===1 || r.activo===true)).map(r=>{
    if (!Number.isSafeInteger(r[key]) || r[key]<1 || seen.has(r[key]) || typeof r.nombre!=='string' || !r.nombre.trim()) throw new Error('Catálogo ambiguo.');
    seen.add(r[key]); return r;
  });
}
export function catalog(data) {
  const map=new Map();
  for(const r of activeRows(data,'id_comando')) {
    if(map.has(r.nombre) || !Number.isSafeInteger(r.codigo)) throw new Error('Comando ambiguo.');
    map.set(r.nombre,r);
  }
  const stop=map.get('DETENER');
  if(stop?.id_comando!==13 || stop.codigo!==13) throw new Error('Cambió DETENER. Revisa el catálogo.');
  return map;
}
