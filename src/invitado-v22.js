"use strict";
(()=>{
const API="https://vehiculo-iot.duckdns.org/v43/invitado/catalogo",$=id=>document.getElementById(id);
let models=[],selected=null,part=0,serial=0,controller=null,timer=null,started=0;
const phases=["Presentación del modelo","Vista conceptual de la estructura","Vista conceptual del brazo","Resumen del modelo"];
const text=(v,fallback="—")=>typeof v==="string"&&v.trim()?v:fallback;
function status(s,error=false){$("status").textContent=s;$("status").dataset.error=String(error);}
function stop(message="Presentación detenida"){
 if(timer!==null){window.clearInterval(timer);timer=null;}
 $("start").disabled=false;$("stop").disabled=true;$("phase").textContent=message;
}
function resetPreview(){stop("Lista para iniciar");$("progress").value=0;$("remaining").textContent="Duración: 20 s";$("virtual").hidden=true;$("details").hidden=false;}
function clear(){resetPreview();models=[];selected=null;part=0;$("model").replaceChildren();$("catalog").hidden=true;$("description").textContent="";$("code").textContent="—";$("count").textContent="—";$("desc-pager").hidden=true;}
function paintDesc(){
 if(!selected)return;
 const chars=Array.from(selected.description),size=100,total=Math.max(1,Math.ceil(chars.length/size));part=Math.max(0,Math.min(part,total-1));
 $("description").textContent=chars.slice(part*size,(part+1)*size).join("");
 $("desc-pager").hidden=total===1;$("desc-page").textContent=(part+1)+" / "+total;$("desc-prev").disabled=part===0;$("desc-next").disabled=part>=total-1;
}
function choose(){resetPreview();part=0;const raw=$("model").value,i=Number(raw);selected=/^(0|[1-9][0-9]*)$/.test(raw)&&Number.isSafeInteger(i)&&i<models.length?models[i]:null;
 if(!selected){$("catalog").hidden=true;return;} $("catalog").hidden=false;$("code").textContent=selected.code;$("count").textContent=String(models.length);paintDesc();
}
async function load(){
 const id=++serial;if(controller)controller.abort();controller=new AbortController();const ctx=controller;clear();$("refresh").disabled=true;status("Consultando catálogo público…");
 try{
  const res=await fetch(API,{method:"GET",headers:{Accept:"application/json"},credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
  if(id!==serial)return;if(!res.ok)throw new Error("HTTP "+res.status);
  const data=await res.json();if(id!==serial)return;
  if(!Array.isArray(data?.modelos)||!data.modelos.every(m=>m&&typeof m==="object"&&!Array.isArray(m)&&typeof m.nombre==="string"&&m.nombre.trim()))throw new Error("Formato no reconocido");
  models=data.modelos.filter(m=>m.activo!==false&&m.activo!==0&&m.activo!=="0").map(m=>({name:text(m.nombre),code:text(m.codigo),description:text(m.descripcion,"Sin descripción registrada.")}));
  if(!models.length){status("No hay modelos disponibles en el catálogo público.");return;}
  models.forEach((m,i)=>{const opt=document.createElement("option");opt.value=String(i);opt.textContent=m.name;$("model").append(opt);});
  $("model").value="0";choose();status("Modelos disponibles: "+models.length+". Consulta completada.");
 }catch(e){if(id!==serial)return;clear();status("Catálogo no disponible. Actualiza para volver a consultar.",true);}
 finally{if(id===serial)$("refresh").disabled=false;}
}
function tick(){
 const elapsed=Math.max(0,Math.min(20,(performance.now()-started)/1000));$("progress").value=elapsed;$("remaining").textContent="Tiempo restante: "+Math.ceil(20-elapsed)+" s";
 if(elapsed>=20){stop("Presentación finalizada");return;}$("phase").textContent=phases[Math.min(phases.length-1,Math.floor(elapsed/5))];
}
$("model").addEventListener("change",choose);$("desc-prev").addEventListener("click",()=>{part--;paintDesc();});$("desc-next").addEventListener("click",()=>{part++;paintDesc();});
$("preview").addEventListener("click",()=>{if(!selected)return;resetPreview();$("details").hidden=true;$("virtual").hidden=false;});
$("back").addEventListener("click",resetPreview);
$("start").addEventListener("click",()=>{if(!selected||$("virtual").hidden||timer!==null)return;started=performance.now();$("start").disabled=true;$("stop").disabled=false;timer=window.setInterval(tick,100);tick();});
$("stop").addEventListener("click",()=>stop());
$("refresh").addEventListener("click",load);
document.addEventListener("visibilitychange",()=>{if(document.hidden&&timer!==null)stop();});
window.addEventListener("pagehide",()=>{serial++;if(controller)controller.abort();clear();$("refresh").disabled=false;});
window.addEventListener("pageshow",event=>{if(event.persisted)load();});
load();
})();
