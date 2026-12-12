import {CONFIG,CODES} from './config.js';
export class ApiError extends Error {constructor(message,status=0){super(message);this.status=status;}}
export async function request(path,{method='GET',body,token,timeout=CONFIG.timeout,signal}={}){
 const ac=new AbortController(), abort=()=>ac.abort();if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,timeout);try{const headers={Accept:'application/json'};if(token)headers.Authorization='Bearer '+token;
 if(body!==undefined&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
 const r=await fetch(CONFIG.api+path,{method,body,headers,signal:ac.signal,cache:'no-store',redirect:'error'});let j;try{j=await r.json();}catch{throw new ApiError('Respuesta no JSON',r.status);}
 if(!r.ok)throw new ApiError(r.status===429?'Cuota agotada o límite de solicitudes; no se reintenta.':`HTTP ${r.status}`,r.status);return j;
 }catch(e){if(e instanceof ApiError)throw e;throw new ApiError(e.name==='AbortError'?'Solicitud cancelada o timeout':'Error de conexión');}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
export const login=(usuario,contrasena)=>request('/auth/login',{method:'POST',body:{usuario,contrasena}});
export async function catalog(){const data=await request('/comandos/vehiculo/1');return validateCatalog(Array.isArray(data)?data:data?.value);}
export function validateCatalog(rows){if(!Array.isArray(rows))throw Error('Catálogo inválido');const result=new Map(), ids=new Set();for(const x of rows){if(Number(x?.activo)!==1||Number(x.id_vehiculo)!==CONFIG.vehicle)continue;const code=Number(x.codigo),id=Number(x.id_comando);if(!Object.hasOwn(CODES,code))continue;if(!Number.isInteger(id)||id<=0||result.has(code)||ids.has(id)||typeof x.nombre!=='string')throw Error('Catálogo ambiguo');result.set(code,{id,name:x.nombre});ids.add(id);}if(result.size!==13||result.get(13)?.name.trim().toUpperCase()!=='DETENER')throw Error('Catálogo 1–13 incompleto o STOP incorrecto');return result;}
export const sendMovement=(id,token)=>{if(!CONFIG.benchEnabled)throw Error('Escrituras de banco deshabilitadas en configuración');if(!Number.isInteger(id)||id<=0||!token)throw Error('Contrato REST inválido');return request('/estado/movimiento',{method:'POST',token,body:{id_vehiculo:CONFIG.vehicle,id_comando:id,origen:'VOZ_BANCO'}});};
