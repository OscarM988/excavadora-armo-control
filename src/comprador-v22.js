"use strict";
(()=>{
const API="https://vehiculo-iot.duckdns.org/v43",$=id=>document.getElementById(id);
let token=null,vehicles=[],generation=0,controller=null;
let monitorTimer=null,monitorBusy=false,monitorSerial=0,monitorController=null,monitorDeadline=null;
const BUYER_DEMOS_RELEASED=true;
const BUYER_HISTORY_RELEASED=true;
let demos=[],demoSteps=[],demoIndex=0,demoSerial=0,demoController=null;
function clearDemos(){
 demoSerial++;if(demoController)demoController.abort();demoController=null;demos=[];demoSteps=[];demoIndex=0;
 $("buyer-demo-select").replaceChildren();$("buyer-demo-detail").textContent="";$("buyer-demo-message").textContent="";$("buyer-demo-prev").disabled=true;$("buyer-demo-next").disabled=true;
 if($("buyer-demo-dialog").open)$("buyer-demo-dialog").close();
}
const validId=v=>(typeof v==="number"||typeof v==="string"&&/^[1-9][0-9]*$/.test(v))&&Number.isSafeInteger(Number(v))&&Number(v)>0;
const label=(v,fallback="—")=>typeof v==="string"&&v.trim()?v.slice(0,120):fallback;
function status(s,error=false){$("status").textContent=s;$("status").dataset.error=String(error);}
function begin(){if(controller)controller.abort();controller=new AbortController();return{id:++generation,signal:controller.signal};}
function current(ctx){return ctx.id===generation;}
function clearVehicle(){ $("buyer-control-open").disabled=true;closeLocalControl();stopMonitor();clearMonitor();clearHistory();clearCapabilities();clearDemos();$("buyer-demos").hidden=true; $("vehicle-panel").hidden=true;$("identifier").textContent="—";$("vehicle-id").textContent="—";$("assignment").textContent="—";$("connection").textContent="—";}
function clearList(){vehicles=[];$("vehicle").replaceChildren();clearVehicle();}
function reset(message="Sesión cerrada.",error=false){generation++;if(controller)controller.abort();controller=null;token=null;clearList();$("password").value="";$("login-panel").hidden=false;$("buyer-panel").hidden=true;$("enter").disabled=false;$("refresh").disabled=false;status(message,error);}
class HttpError extends Error{constructor(code){super("HTTP "+code);this.code=code;}}
async function request(path,ctx,credentials){
 const login=path==="/usuario/auth/login";
 const idMatch=path.match(/^\/usuario\/vehiculos\/([1-9][0-9]*)\/(?:estado|comandos-permitidos|control-continuo\/estado)$/);
 const historyMatch=BUYER_HISTORY_RELEASED?path.match(/^\/usuario\/vehiculos\/([1-9][0-9]*)\/historial$/):null;
 const historyAllowed=historyMatch&&$("vehicle").value===historyMatch[1]&&vehicles.some(v=>String(v.id)===historyMatch[1]);
 const demoMatch=BUYER_DEMOS_RELEASED?path.match(/^\/usuario\/vehiculos\/([1-9][0-9]*)\/demos(?:\/([1-9][0-9]*)\/movimientos)?$/):null;
 const demoAllowed=demoMatch&&vehicles.some(v=>String(v.id)===demoMatch[1])&&$("vehicle").value===demoMatch[1]&&(!demoMatch[2]||demos.some(d=>String(d.id_demo)===demoMatch[2]&&String(d.id_vehiculo)===demoMatch[1]));
 if(login!==Boolean(credentials)||(!login&&(!token||!(path==="/usuario/mis-vehiculos"||idMatch&&$("vehicle").value===idMatch[1]&&vehicles.some(v=>String(v.id)===idMatch[1])||demoAllowed||historyAllowed))))throw new Error("Solicitud no permitida");
 const headers={Accept:"application/json"};if(login)headers["Content-Type"]="application/json";else headers.Authorization="Bearer "+token;
 const res=await fetch(API+path,{method:login?"POST":"GET",headers,body:login?JSON.stringify(credentials):undefined,signal:ctx.signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
 if(!res.ok)throw new HttpError(res.status);return await res.json();
}
function choose(){
 const selected=$("vehicle").value;const row=vehicles.find(v=>String(v.id)===selected);if(!row){clearVehicle();return null;}
 $("buyer-control-open").disabled=false;$("history-open").disabled=!BUYER_HISTORY_RELEASED;$("vehicle-panel").hidden=false;$("buyer-demos").hidden=false;$("buyer-demos").disabled=!BUYER_DEMOS_RELEASED;$("identifier").textContent=row.name;$("vehicle-id").textContent=String(row.id);$("assignment").textContent=row.date;$("connection").textContent="Sin consultar";return row;
}
async function readState(ctx){
 closeLocalControl();stopMonitor();clearMonitor();clearHistory();clearCapabilities();clearDemos();
 const row=choose();if(!row)return;
 $("connection").textContent="Consultando…";
 try{
  const data=await request("/usuario/vehiculos/"+row.id+"/estado",ctx);
  if(!current(ctx)||$("vehicle").value!==String(row.id))return;
  paintMonitor(data,row.id);
  status("Vehículos asignados: "+vehicles.length+". Consulta completada.");
 }catch(e){if(!current(ctx))return;if(e.code===401||e.code===403){reset("Acceso no autorizado o sesión vencida. Inicia sesión nuevamente.",true);return;}clearMonitor();$("connection").textContent=e.code===404?"Sin estado registrado":"No disponible";status("No se pudo confirmar el estado del vehículo.",true);}
}
function clearMonitor(){
 $("current-command").textContent="—";$("current-code").textContent="—";$("last-update").textContent="—";$("monitor-checked").textContent="Sin consulta vigente";
}
function paintMonitor(data,id){
 if(!data||typeof data!=="object"||Array.isArray(data)||!validId(data.id_vehiculo)||Number(data.id_vehiculo)!==id)throw new Error("Estado de otro vehículo o formato no reconocido");
 const connected=data.conectado;
 $("connection").textContent=connected===true||connected===1?"En línea según API":connected===false||connected===0?"Fuera de línea según API":"No informado por API";
 $("current-command").textContent=label(data.comando,"No informado");
 $("current-code").textContent=label(data.codigo,"No informado");
 $("last-update").textContent=label(data.fecha_actualizacion,"No informada");
 $("monitor-checked").textContent="Respuesta recibida: "+new Date().toLocaleTimeString("es-MX");
}
function stopMonitor(){
 monitorSerial++;if(monitorTimer!==null)window.clearInterval(monitorTimer);monitorTimer=null;
 if(monitorController)monitorController.abort();monitorController=null;monitorBusy=false;
 if(monitorDeadline!==null)window.clearTimeout(monitorDeadline);monitorDeadline=null;
 $("auto-monitor").checked=false;
}
async function monitorTick(){
 if(!token||document.hidden||monitorBusy||!$("auto-monitor").checked)return;
 const id=Number($("vehicle").value);
 if(!vehicles.some(v=>v.id===id)){stopMonitor();clearMonitor();return;}
 const gen=generation,serial=++monitorSerial;
 monitorController=new AbortController();const ctrl=monitorController;
 monitorBusy=true;monitorDeadline=window.setTimeout(()=>ctrl.abort(),8000);
 const live=()=>token&&gen===generation&&serial===monitorSerial&&String(id)===$("vehicle").value&&$("auto-monitor").checked;
 try{
  const data=await request("/usuario/vehiculos/"+id+"/estado",{signal:ctrl.signal});
  if(!live())return;paintMonitor(data,id);
 }catch(e){
  if(!live())return;
  if([401,403].includes(e.code)){reset("Acceso no autorizado o sesión vencida.",true);return;}
  clearMonitor();$("connection").textContent="Estado no confirmado";stopMonitor();status("Monitoreo detenido: no se pudo confirmar el estado. Actualiza manualmente.",true);
 }finally{if(serial===monitorSerial){monitorBusy=false;monitorController=null;if(monitorDeadline!==null)window.clearTimeout(monitorDeadline);monitorDeadline=null;}}
}
$("auto-monitor").addEventListener("change",()=>{
 if(!$("auto-monitor").checked){stopMonitor();return;}
 if(!token||document.hidden||$("refresh").disabled||!vehicles.some(v=>String(v.id)===$("vehicle").value)){stopMonitor();return;}
 if(monitorTimer!==null)return;
 monitorTimer=window.setInterval(monitorTick,10000);void monitorTick();
});
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopMonitor();});
let capabilitySerial=0,capabilityController=null;
function clearCapabilities(){
 capabilitySerial++;if(capabilityController)capabilityController.abort();capabilityController=null;
 $("capability-list").replaceChildren();$("capability-message").textContent="";$("capability-open").disabled=false;
 if($("capability-dialog").open)$("capability-dialog").close();
}
async function openCapabilities(){
 const id=Number($("vehicle").value);
 if(!token||!vehicles.some(v=>v.id===id))return;
 clearCapabilities();$("capability-dialog").showModal();$("capability-message").textContent="Consultando permisos…";
 const serial=capabilitySerial,gen=generation,ctrl=new AbortController();capabilityController=ctrl;
 const live=()=>token&&gen===generation&&serial===capabilitySerial&&String(id)===$("vehicle").value&&$("capability-dialog").open;
 try{
  const rows=await request("/usuario/vehiculos/"+id+"/comandos-permitidos",{signal:ctrl.signal});
  if(!live())return;
  if(!Array.isArray(rows)||!rows.every(c=>c&&typeof c.codigo==="string"&&c.codigo.trim()&&typeof c.nombre==="string"&&Number.isSafeInteger(Number(c.duracion_maxima_ms))&&Number(c.duracion_maxima_ms)>0)||new Set(rows.map(c=>c.codigo)).size!==rows.length)throw new Error("Permisos no reconocidos");
  for(const row of rows){const li=document.createElement("li");li.textContent=label(row.nombre)+" ("+label(row.codigo)+") · límite informado: "+Number(row.duracion_maxima_ms)+" ms";$("capability-list").append(li);}
  $("capability-message").textContent=rows.length?rows.length+" comandos autorizados por el servidor. Solo consulta.":"No se informaron comandos autorizados.";
 }catch(e){
  if(!live())return;
  if([401,403].includes(e.code)){reset("Acceso no autorizado o sesión vencida.",true);return;}
  $("capability-message").textContent="Consulta no disponible. No se envió ningún comando.";
 }finally{if(serial===capabilitySerial)capabilityController=null;}
}
$("capability-open").addEventListener("click",openCapabilities);
$("capability-close").addEventListener("click",clearCapabilities);
$("capability-dialog").addEventListener("cancel",e=>{e.preventDefault();clearCapabilities();});
let historySerial=0,historyController=null;
function clearHistory(){
 historySerial++;if(historyController)historyController.abort();historyController=null;
 $("history-list").replaceChildren();$("history-message").textContent="";
 if($("history-dialog").open)$("history-dialog").close();
}
function validHistory(data,id){
 return data&&data.id_vehiculo===id&&data.alcance==="actividad_vehiculo_primera_asignacion"&&data.atribucion_personal===false&&data.solo_lectura===true&&Array.isArray(data.movimientos)&&data.movimientos.length<=10&&new Set(data.movimientos.map(m=>Number(m?.id_historial))).size===data.movimientos.length&&data.movimientos.every(m=>validId(m?.id_historial)&&validId(m.id_comando)&&typeof m.fecha_hora==="string"&&m.fecha_hora.trim()&&(m.comando===null||typeof m.comando==="string")&&(m.codigo===null||typeof m.codigo==="string"));
}
async function openHistory(){
 const id=Number($("vehicle").value);
 if(!BUYER_HISTORY_RELEASED||!token||!vehicles.some(v=>v.id===id))return;
 clearHistory();$("history-dialog").showModal();$("history-message").textContent="Consultando actividad autorizada…";
 const serial=historySerial,gen=generation,ctrl=new AbortController();historyController=ctrl;
 const live=()=>token&&gen===generation&&serial===historySerial&&String(id)===$("vehicle").value&&$("history-dialog").open;
 try{
  const d=await request("/usuario/vehiculos/"+id+"/historial",{signal:ctrl.signal});
  if(!live())return;
  if(!validHistory(d,id))throw new Error("Respuesta no reconocida");
  for(const m of d.movimientos){const li=document.createElement("li");li.textContent=label(m.comando,"Comando registrado")+" · "+label(m.codigo)+" · "+label(m.fecha_hora);$("history-list").append(li);}
  $("history-message").textContent=d.movimientos.length?d.movimientos.length+" eventos recientes de la primera asignación. No identifican al operador.":"No hay actividad registrada dentro del periodo autorizado.";
 }catch(e){
  if(!live())return;
  if(e.code===401){reset("Sesión vencida. Inicia sesión nuevamente.",true);return;}
  $("history-list").replaceChildren();
  $("history-message").textContent=e.code===403||e.code===503?"Historial no disponible para esta asignación.":"No se pudo confirmar el historial. No se mostrarán datos.";
 }finally{if(serial===historySerial)historyController=null;}
}
$("history-open").addEventListener("click",openHistory);
$("history-close").addEventListener("click",clearHistory);
$("history-dialog").addEventListener("cancel",e=>{e.preventDefault();clearHistory();});
// Consola de ensayo local. No usa el transporte físico, ni siquiera para STOP.
let localOwner=null,localReleases=[],localVehicle=null;
let v20Serial=0,v20Controller=null,v20Timeout=null;
const localDirections={ArrowUp:"Arriba",ArrowDown:"Abajo",ArrowLeft:"Izquierda",ArrowRight:"Derecha"};
function localReady(){return Boolean(token)&&$("buyer-control-dialog").open&&localVehicle!==null&&String(localVehicle)===$("vehicle").value&&vehicles.some(v=>v.id===localVehicle)&&!document.hidden;}
function localNeutral(){for(const finish of localReleases)finish();localOwner=null;$("buyer-control-status").textContent="NEUTRAL · sin órdenes físicas";}
function closeLocalControl(){clearV20();localNeutral();localVehicle=null;if($("buyer-control-dialog").open)$("buyer-control-dialog").close();}
function clearV20(){
 v20Serial++;
 if(v20Controller)v20Controller.abort();v20Controller=null;
 if(v20Timeout!==null)window.clearTimeout(v20Timeout);v20Timeout=null;
 $("buyer-v20-status").textContent="Disponibilidad física sin consultar.";
}
function describeV20(data,id){
 if(!data||data.version!=="V20"||Number(data.id_vehiculo)!==id||data.confirmacion_fisica!==false||!["habilitado","vigilancia_activa","sesion_autorizada","bloqueado","disponible"].every(k=>typeof data[k]==="boolean"))throw new Error("Respuesta V20 no reconocida");
 if(id!==1)return "Vehículo fuera del piloto físico V20. Ensayo local únicamente.";
 const blockers=[];
 if(!data.habilitado)blockers.push("control continuo deshabilitado");
 if(!data.vigilancia_activa)blockers.push("vigilancia no activa");
 if(!data.sesion_autorizada)blockers.push("sin sesión supervisada autorizada");
 if(data.bloqueado)blockers.push("bloqueo de emergencia");
 if(blockers.length)return "Control físico no disponible: "+blockers.join("; ")+".";
 return data.disponible===true&&data.estado_control?.estado==="INACTIVO"?"API reporta disponibilidad V20. Este portal sigue en ensayo local; no confirma seguridad física.":"Control físico no disponible según API.";
}
async function queryV20(){
 clearV20();if(!localReady())return;
 const id=localVehicle,gen=generation,serial=v20Serial,ctrl=new AbortController();
 v20Controller=ctrl;v20Timeout=window.setTimeout(()=>ctrl.abort(),8000);
 const live=()=>serial===v20Serial&&gen===generation&&localVehicle===id&&localReady();
 $("buyer-v20-status").textContent="Consultando disponibilidad física V20…";
 try{
  const data=await request("/usuario/vehiculos/"+id+"/control-continuo/estado",{signal:ctrl.signal});
  if(live())$("buyer-v20-status").textContent=describeV20(data,id);
 }catch(e){
  if(!live())return;
  if([401,403].includes(e.code)){reset("Acceso no autorizado o sesión vencida.",true);return;}
  $("buyer-v20-status").textContent="Disponibilidad física no confirmada. Ensayo local únicamente.";
 }finally{if(serial===v20Serial){v20Controller=null;if(v20Timeout!==null)window.clearTimeout(v20Timeout);v20Timeout=null;}}
}
function wireLocalPad(id){
 const pad=$(id);let pointer=null,key=null;
 function draw(k){pad.dataset.dir=k||"";$(id+"-state").textContent=localDirections[k]||"NEUTRAL";$("buyer-control-status").textContent=k?"Ensayo local · "+(id==="buyer-direction"?"Dirección":"Brazo")+" · "+localDirections[k]:"NEUTRAL · sin órdenes físicas";}
 function finish(){const old=pointer;pointer=null;key=null;if(localOwner===id)localOwner=null;pad.dataset.dir="";$(id+"-state").textContent="NEUTRAL";if(old!==null&&pad.hasPointerCapture(old))pad.releasePointerCapture(old);if(!localOwner)$("buyer-control-status").textContent="NEUTRAL · sin órdenes físicas";}
 function claim(){if(!localReady()||localOwner!==null)return false;localOwner=id;return true;}
 function locate(e){if(!localReady()){finish();return;}const b=pad.getBoundingClientRect(),x=e.clientX-b.left-b.width/2,y=e.clientY-b.top-b.height/2;draw(Math.hypot(x,y)<b.width*.15?"":Math.abs(x)>Math.abs(y)?(x>0?"ArrowRight":"ArrowLeft"):(y>0?"ArrowDown":"ArrowUp"));}
 pad.addEventListener("pointerdown",e=>{if(e.button!==0||!claim())return;e.preventDefault();pad.focus();pointer=e.pointerId;try{pad.setPointerCapture(pointer);}catch{finish();return;}locate(e);});
 pad.addEventListener("pointermove",e=>{if(pointer===e.pointerId)locate(e);});
 for(const type of ["pointerup","pointercancel","lostpointercapture"])pad.addEventListener(type,e=>{if(pointer===e.pointerId)finish();});
 pad.addEventListener("keydown",e=>{if(!Object.hasOwn(localDirections,e.key))return;e.preventDefault();if(!e.repeat&&claim()){key=e.key;draw(key);}});
 pad.addEventListener("keyup",e=>{if(e.key===key)finish();});
 pad.addEventListener("blur",finish);
 return finish;
}
localReleases=["buyer-direction","buyer-arm"].map(wireLocalPad);
$("buyer-control-open").addEventListener("click",()=>{
 const row=vehicles.find(v=>String(v.id)===$("vehicle").value);
 if(!token||!row)return;closeLocalControl();localVehicle=row.id;$("buyer-control-name").textContent=row.name;$("buyer-control-dialog").showModal();localNeutral();void queryV20();
});
$("buyer-control-stop").addEventListener("click",localNeutral);
$("buyer-control-demos").addEventListener("click",()=>{if(!localReady())return;closeLocalControl();$("buyer-demos").click();});
$("buyer-control-close").addEventListener("click",closeLocalControl);
$("buyer-control-dialog").addEventListener("cancel",e=>{e.preventDefault();closeLocalControl();});
$("buyer-control-dialog").addEventListener("close",()=>{if(!$("buyer-control-dialog").open){clearV20();localNeutral();localVehicle=null;}});
window.addEventListener("blur",localNeutral);
document.addEventListener("visibilitychange",()=>{if(document.hidden){clearV20();localNeutral();}});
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
function paintDemo(){
 $("buyer-demo-prev").disabled=demoIndex<=0;
 $("buyer-demo-next").disabled=demoIndex>=demoSteps.length-1;
 const step=demoSteps[demoIndex];
 $("buyer-demo-detail").textContent=step?"Paso "+(demoIndex+1)+" de "+demoSteps.length+" · "+label(step.comando,"Comando #"+step.id_comando)+" · Duración: "+step.duracion_ms+" ms · Pausa: "+step.pausa_ms+" ms":"Sin movimientos registrados.";
}
function demoContext(){if(demoController)demoController.abort();demoController=new AbortController();return {serial:++demoSerial,gen:generation,vehicle:$("vehicle").value,signal:demoController.signal};}
function demoCurrent(c){return token&&c.serial===demoSerial&&c.gen===generation&&c.vehicle===$("vehicle").value&&$("buyer-demo-dialog").open;}
function demoError(e,c){if(!demoCurrent(c))return;if([401,403].includes(e.code)){reset("Acceso no autorizado o sesión vencida.",true);return;} $("buyer-demo-message").textContent="Consulta no disponible"+(e.code?" (HTTP "+e.code+")":"")+". No se ha ejecutado ninguna demostración.";}
async function openDemos(){
 if(!BUYER_DEMOS_RELEASED||!token||!vehicles.some(v=>String(v.id)===$("vehicle").value))return;
 clearDemos();$("buyer-demo-dialog").showModal();
 const c=demoContext();$("buyer-demo-message").textContent="Consultando demostraciones…";
 try{
 const data=await request("/usuario/vehiculos/"+c.vehicle+"/demos",c);
 if(!demoCurrent(c))return;
 if(!Array.isArray(data)||!data.every(d=>validId(d?.id_demo)&&String(d.id_vehiculo)===c.vehicle)||new Set(data.map(d=>Number(d.id_demo))).size!==data.length)throw new Error("Respuesta inválida");
 demos=data;const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Selecciona una demostración";$("buyer-demo-select").append(placeholder);
 for(const d of demos){const o=document.createElement("option");o.value=String(d.id_demo);o.textContent=label(d.nombre,"DEMO #"+d.id_demo);$("buyer-demo-select").append(o);}
 $("buyer-demo-select").value="";$("buyer-demo-message").textContent=demos.length?demos.length+" demostración(es) disponibles. Solo consulta.":"No hay demostraciones disponibles.";
 }catch(e){demoError(e,c);}
}
async function readDemo(){
 const d=demos.find(d=>String(d.id_demo)===$("buyer-demo-select").value&&String(d.id_vehiculo)===$("vehicle").value);
 const c=demoContext();demoSteps=[];demoIndex=0;paintDemo();if(!d||!demoCurrent(c))return;
 $("buyer-demo-message").textContent="Consultando secuencia…";
 try{
 const data=await request("/usuario/vehiculos/"+c.vehicle+"/demos/"+Number(d.id_demo)+"/movimientos",c);
 if(!demoCurrent(c)||$("buyer-demo-select").value!==String(d.id_demo))return;
 if(!data||data.solo_lectura!==true||String(data.id_vehiculo)!==c.vehicle||Number(data.id_demo)!==Number(d.id_demo)||!Array.isArray(data.movimientos)||!data.movimientos.every(m=>validId(m?.id_comando)&&validId(m.orden)&&Number.isSafeInteger(Number(m.duracion_ms))&&Number(m.duracion_ms)>0&&m.pausa_ms!=null&&Number.isSafeInteger(Number(m.pausa_ms))&&Number(m.pausa_ms)>=0))throw new Error("Respuesta inválida");
 demoSteps=data.movimientos;paintDemo();$("buyer-demo-message").textContent="Secuencia registrada · solo consulta. No ejecutada físicamente.";
 }catch(e){demoError(e,c);}
}
$("buyer-demos").addEventListener("click",openDemos);
$("buyer-demo-select").addEventListener("change",readDemo);
$("buyer-demo-close").addEventListener("click",clearDemos);
$("buyer-demo-dialog").addEventListener("cancel",e=>{e.preventDefault();clearDemos();});
$("buyer-demo-prev").addEventListener("click",()=>{if(demoIndex>0){demoIndex--;paintDemo();}});
$("buyer-demo-next").addEventListener("click",()=>{if(demoIndex<demoSteps.length-1){demoIndex++;paintDemo();}});
$("refresh").addEventListener("click",load);$("logout").addEventListener("click",()=>reset());window.addEventListener("pagehide",()=>reset());
})();
