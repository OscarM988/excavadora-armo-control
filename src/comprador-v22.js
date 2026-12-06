"use strict";
(()=>{
const API="https://vehiculo-iot.duckdns.org/v43",$=id=>document.getElementById(id);
let token=null,vehicles=[],generation=0,controller=null;
const validId=v=>(typeof v==="number"||typeof v==="string"&&/^[1-9][0-9]*$/.test(v))&&Number.isSafeInteger(Number(v))&&Number(v)>0;
const label=(v,fallback="—")=>typeof v==="string"&&v.trim()?v.slice(0,120):fallback;
function status(s,error=false){$("status").textContent=s;$("status").dataset.error=String(error);}
function begin(){if(controller)controller.abort();controller=new AbortController();return{id:++generation,signal:controller.signal};}
function current(ctx){return ctx.id===generation;}
function clearVehicle(){ $("vehicle-panel").hidden=true;$("identifier").textContent="—";$("vehicle-id").textContent="—";$("assignment").textContent="—";$("connection").textContent="—";}
function clearList(){vehicles=[];$("vehicle").replaceChildren();clearVehicle();}
function reset(message="Sesión cerrada.",error=false){generation++;if(controller)controller.abort();controller=null;token=null;clearList();$("password").value="";$("login-panel").hidden=false;$("buyer-panel").hidden=true;$("enter").disabled=false;$("refresh").disabled=false;status(message,error);}
class HttpError extends Error{constructor(code){super("HTTP "+code);this.code=code;}}
async function request(path,ctx,credentials){
 const login=path==="/usuario/auth/login";
 const idMatch=path.match(/^\/usuario\/vehiculos\/([1-9][0-9]*)\/estado$/);
 if(login!==Boolean(credentials)||(!login&&(!token||!(path==="/usuario/mis-vehiculos"||idMatch&&vehicles.some(v=>String(v.id)===idMatch[1])))))throw new Error("Solicitud no permitida");
 const headers={Accept:"application/json"};if(login)headers["Content-Type"]="application/json";else headers.Authorization="Bearer "+token;
 const res=await fetch(API+path,{method:login?"POST":"GET",headers,body:login?JSON.stringify(credentials):undefined,signal:ctx.signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
 if(!res.ok)throw new HttpError(res.status);return await res.json();
}
function choose(){
 const selected=$("vehicle").value;const row=vehicles.find(v=>String(v.id)===selected);if(!row){clearVehicle();return null;}
 $("vehicle-panel").hidden=false;$("identifier").textContent=row.name;$("vehicle-id").textContent=String(row.id);$("assignment").textContent=row.date;$("connection").textContent="Sin consultar";return row;
}
async function readState(ctx){
 const row=choose();if(!row)return;
 $("connection").textContent="Consultando…";
 try{
  const data=await request("/usuario/vehiculos/"+row.id+"/estado",ctx);
  if(!current(ctx)||$("vehicle").value!==String(row.id))return;
  if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Respuesta no reconocida");
  if(data.id_vehiculo!=null&&(!validId(data.id_vehiculo)||Number(data.id_vehiculo)!==row.id))throw new Error("Vehículo no coincide");
  const connected=data.conectado;
  $("connection").textContent=connected===true||connected===1?"En línea según API":connected===false||connected===0?"Fuera de línea según API":"No informado por API";
  status("Vehículos asignados: "+vehicles.length+". Consulta completada.");
 }catch(e){if(!current(ctx))return;if(e.code===401||e.code===403){reset("Acceso no autorizado o sesión vencida. Inicia sesión nuevamente.",true);return;}$("connection").textContent=e.code===404?"Sin estado registrado":"No disponible";status("No se pudo confirmar el estado del vehículo.",true);}
}
async function load(){
 if(!token)return;
 const previous=$("vehicle").value,ctx=begin();clearList();$("refresh").disabled=true;status("Consultando vehículos asignados…");
 try{
  const data=await request("/usuario/mis-vehiculos",ctx);if(!current(ctx))return;
  if(!Array.isArray(data)||!data.every(v=>v&&typeof v==="object"&&validId(v.id_vehiculo)))throw new Error("Respuesta no reconocida");
  if(new Set(data.map(v=>Number(v.id_vehiculo))).size!==data.length)throw new Error("IDs duplicados");
  vehicles=data.map(v=>({id:Number(v.id_vehiculo),name:label(v.identificador,"Vehículo "+Number(v.id_vehiculo)),date:label(v.fecha_inicio,"No informada")}));
  if(!vehicles.length){status("Actualmente no tienes vehículos asignados.");return;}
  for(const v of vehicles){const opt=document.createElement("option");opt.value=String(v.id);opt.textContent=v.name;$("vehicle").append(opt);}
  $("vehicle").value=vehicles.some(v=>String(v.id)===previous)?previous:String(vehicles[0].id);
  await readState(ctx);
 }catch(e){if(!current(ctx))return;clearList();if(e.code===401||e.code===403){reset("Acceso no autorizado o sesión vencida.",true);return;}status("No fue posible consultar tus vehículos. Actualiza para reintentar.",true);}
 finally{if(current(ctx))$("refresh").disabled=false;}
}
$("login-form").addEventListener("submit",async e=>{
 e.preventDefault();if(token||$("enter").disabled)return;
 const ctx=begin(),credentials={correo:$("email").value.trim(),password:$("password").value};$("password").value="";$("enter").disabled=true;status("Verificando acceso…");
 try{const data=await request("/usuario/auth/login",ctx,credentials);if(!current(ctx))return;if(typeof data?.access_token!=="string"||!data.access_token.trim())throw new Error("Token no recibido");
 token=data.access_token;$("login-panel").hidden=true;$("buyer-panel").hidden=false;await load();
 }catch(e){if(!current(ctx))return;reset(e.code===429?"Demasiados intentos. No se reintentará automáticamente.":e.code===401||e.code===403?"Acceso rechazado. Verifica tu cuenta de comprador.":"No se pudo verificar el acceso.",true);}
 finally{credentials.password="";if(current(ctx))$("enter").disabled=false;}
});
$("vehicle").addEventListener("change",async()=>{if(!token)return;const ctx=begin();$("refresh").disabled=true;await readState(ctx);if(current(ctx))$("refresh").disabled=false;});
$("refresh").addEventListener("click",load);$("logout").addEventListener("click",()=>reset());window.addEventListener("pagehide",()=>reset());
})();
