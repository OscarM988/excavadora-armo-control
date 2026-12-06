"use strict";
(() => {
  const API = "https://vehiculo-iot.duckdns.org/v43";
  const $ = id => document.getElementById(id);
  const sections = [
    {title:"Modelos",path:"/admin/modelos",columns:[["ID","id_modelo"],["Nombre","nombre"],["Código","codigo"],["Descripción","descripcion"],["Activo","activo"]]},
    {title:"Vehículos",path:"/admin/unidades",columns:[["ID","id_unidad"],["Identificador","identificador"],["Modelo","modelo"],["Estado comercial","estado_comercial"]]},
    {title:"Clientes",path:"/admin/clientes",columns:[["ID","id_usuario"],["Nombre","nombre"],["Correo","correo"],["Activo","activo"]]},
    {title:"Asignaciones",path:"/admin/asignaciones",columns:[["Vehículo",r=>r.identificador??r.id_vehiculo],["Cliente","cliente"],["Inicio","fecha_inicio"],["Estado","estado"]]},
    {title:"Demostraciones",path:"/admin/demos",columns:[["ID","id_demo"],["Nombre","nombre"],["Vehículo",r=>r.vehiculo??r.id_vehiculo],["Activo","activo"]]},
    {title:"Auditoría (hasta 50)",path:"/admin/auditoria?limite=50",columns:[["Fecha","fecha_hora"],["Actor","actor"],["Acción","accion"],["Recurso","recurso"],["Resultado","resultado"]]}
  ];
  let token = null, generation = 0, controller = null;
  const allowed = new Set(sections.map(s=>s.path));
  function node(tag,value){const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;}
  function status(message,error=false){$("status").textContent=message;$("status").dataset.error=String(error);}
  function clean(){ $("summary").replaceChildren();$("tables").replaceChildren();$("dashboard").hidden=true; }
  function reset(message,error=false){
    generation++;
    if(controller)controller.abort();
    controller=null;token=null;clean();
    $("password").value="";$("admin-login").hidden=false;$("session-actions").hidden=true;
    $("enter").disabled=false;$("refresh").disabled=false;status(message,error);
  }
  function begin(){
    if(controller)controller.abort();
    controller=new AbortController();
    return {id:++generation,signal:controller.signal};
  }
  class HttpError extends Error {constructor(code){super("HTTP "+code);this.code=code;}}
  async function request(path,context,credentials){
    const login=path==="/admin/auth/login";
    if(login!==Boolean(credentials)||(!login&&(!allowed.has(path)||!token)))throw new Error("Solicitud no permitida");
    const headers={Accept:"application/json"};
    if(login)headers["Content-Type"]="application/json";else headers.Authorization="Bearer "+token;
    const response=await fetch(API+path,{method:login?"POST":"GET",headers,body:login?JSON.stringify(credentials):undefined,
      credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:context.signal});
    if(!response.ok)throw new HttpError(response.status);
    return await response.json();
  }
  function display(value){if(value===true)return "Sí";if(value===false)return "No";if(value==null)return "—";return typeof value==="string"||typeof value==="number"?String(value):"—";}
  function paint(section,rows,error){
    const metric=node("div");metric.className="metric";metric.append(node("strong",error?"—":String(rows.length)),node("span",section.title));$("summary").append(metric);
    const panel=node("section");panel.className="table-panel";panel.append(node("h3",section.title));
    if(error){panel.append(node("p",error));$("tables").append(panel);return;}
    if(!rows.length){panel.append(node("p","Sin registros devueltos por la API."));$("tables").append(panel);return;}
    const wrap=node("div");wrap.className="table-wrap";const table=node("table"),head=node("thead"),header=node("tr"),body=node("tbody");
    for(const [label] of section.columns){const th=node("th",label);th.scope="col";header.append(th);}
    head.append(header);
    for(const row of rows){const tr=node("tr");for(const [,field] of section.columns){tr.append(node("td",display(typeof field==="function"?field(row):row[field])));}body.append(tr);}
    table.append(head,body);wrap.append(table);panel.append(wrap);$("tables").append(panel);
  }
  async function load(){
    if(!token)return;
    const ctx=begin();clean();$("refresh").disabled=true;status("Consultando registros administrativos…");
    const results=await Promise.allSettled(sections.map(s=>request(s.path,ctx)));
    if(ctx.id!==generation)return;
    if(results.some(r=>r.status==="rejected"&&[401,403].includes(r.reason?.code))){reset("Sesión no autorizada o vencida. Vuelve a iniciar sesión.",true);return;}
    let failed=0;
    results.forEach((r,i)=>{
      if(r.status==="fulfilled"&&Array.isArray(r.value)&&r.value.every(x=>x&&typeof x==="object"&&!Array.isArray(x)))paint(sections[i],r.value);
      else{failed++;paint(sections[i],[],r.status==="rejected"&&r.reason?.code?"Consulta no disponible (HTTP "+r.reason.code+").":"No se recibió una lista válida de la API.");}
    });
    $("dashboard").hidden=false;$("refresh").disabled=false;
    status(failed?"Sesión administrativa iniciada. "+failed+" consulta(s) no disponible(s).":"Sesión administrativa iniciada. Consultas completadas.",Boolean(failed));
  }
  $("admin-login").addEventListener("submit",async event=>{
    event.preventDefault();
    if($("enter").disabled||token)return;
    const ctx=begin();$("enter").disabled=true;status("Verificando acceso administrativo…");
    const credentials={correo:$("email").value.trim(),password:$("password").value};$("password").value="";
    try{
      const data=await request("/admin/auth/login",ctx,credentials);
      if(ctx.id!==generation)return;
      if(typeof data?.access_token!=="string"||!data.access_token)throw new Error("Token no recibido");
      token=data.access_token;$("admin-login").hidden=true;$("session-actions").hidden=false;
      await load();
    }catch(error){
      if(ctx.id!==generation)return;
      const code=error?.code;
      reset(code===401||code===403?"Acceso administrativo rechazado (HTTP "+code+"). Verifica tu cuenta; no se reintentará automáticamente.":code===429?"Demasiados intentos (HTTP 429). No sigas intentando.":code?"Inicio de sesión no disponible (HTTP "+code+").":"No se pudo verificar el acceso. Comprueba la conexión y la configuración de la API.",true);
    }finally{credentials.password="";if(ctx.id===generation)$("enter").disabled=false;}
  });
  $("refresh").addEventListener("click",load);
  $("logout").addEventListener("click",()=>reset("Sesión administrativa cerrada."));
  window.addEventListener("pagehide",()=>reset("Sesión administrativa cerrada."));
})();
