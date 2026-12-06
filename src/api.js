import {base, routes, vehicle} from './config.js';
let session = null;
export const logged = () => Boolean(session && Date.now() < session.until);
export function logout() { session = null; }
async function request(route, {body, write = false, auth = false} = {}) {
  const headers = {Accept:'application/json'};
  if (auth) {
    if (!logged()) throw new Error('Sesión vencida. Inicia sesión.');
    headers.Authorization = 'Bearer ' + session.token;
  }
  if (body) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(base + route, {method:write?'POST':'GET', headers,
      body:body && JSON.stringify(body), signal:controller.signal, cache:'no-store',
      credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'});
    if (auth && response.status === 401) logout();
    if (!response.ok) throw new Error('Solicitud rechazada (HTTP ' + response.status + ').');
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Tiempo agotado. Resultado sin verificar.');
    if (error instanceof TypeError) throw new Error('Sin respuesta accesible. Revisa red, HTTPS y CORS.');
    throw error;
  } finally { clearTimeout(timer); }
}
export async function login(usuario, contrasena) {
  const r = await request(routes.login,{body:{usuario,contrasena},write:true});
  if (typeof r?.access_token !== 'string' || !r.access_token || r.token_type?.toLowerCase() !== 'bearer' || !(Number.isFinite(r.expires_in) && r.expires_in>0)) throw new Error('Respuesta de sesión inválida.');
  session = {token:r.access_token, until:Date.now()+r.expires_in*1000};
}
export const health = async () => (await request(routes.health))?.estado === 'activo';
export const commands = () => request(routes.commands);
export const demos = () => request(routes.demos);
export async function execution() {
  const r = await request(routes.execution);
  if (r?.id_vehiculo !== vehicle || !['sin_ejecucion','ejecutando','cancelando','finalizado','error','cancelado'].includes(r.estado)) throw new Error('Estado DEMO desconocido.');
  return r.estado;
}
export async function move(cmd) {
  const r = await request(routes.move,{write:true,auth:true,body:{id_vehiculo:vehicle,id_comando:cmd.id_comando}});
  if (r?.id_vehiculo!==vehicle || r.id_comando!==cmd.id_comando || r.codigo!==cmd.codigo || r.persistido!==true) throw new Error('Registro de movimiento sin confirmar.');
}
export async function start(id_demo) {
  const r=await request(routes.start,{write:true,auth:true,body:{id_vehiculo:vehicle,id_demo}});
  if(r?.id_vehiculo!==vehicle || r.id_demo!==id_demo || r.estado!=='ejecutando') throw new Error('Inicio sin confirmar.');
}
export async function cancel() {
  const r=await request(routes.cancel,{write:true,auth:true});
  if(r?.id_vehiculo!==vehicle || r.estado!=='cancelando') throw new Error('Cancelación sin confirmar.');
}

export const readVehicleState = () => request(routes.lastState);
export const readVehicleHistory = () => request(routes.history);
