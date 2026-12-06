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
  let records = [], view = "overview", page = 0, pageSize = 4, selectedRecord = null, part = 0;
  const menu = Array.from($("admin-menu").querySelectorAll("button[data-view]"));
  const allowed = new Set(sections.map(s=>s.path));
  function node(tag,value){const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;}
  function status(message,error=false){$("status").textContent=message;$("status").dataset.error=String(error);}
  function clean(){ closeRecord();page=0;records=[];$("pagination").hidden=true;$("summary").replaceChildren();$("tables").replaceChildren();$("assignment-summary").replaceChildren();$("record-filter").value="";$("record-count").textContent="";$("dashboard").hidden=true; }
  function reset(message,error=false){
    generation++;
    if(controller)controller.abort();
    controller=null;token=null;clean();view="overview";document.body.classList.remove("authenticated");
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
  function cellValue(row,field){const value=typeof field==="function"?field(row):row[field];return field==="activo"&&(value===1||value==="1")?"Sí":field==="activo"&&(value===0||value==="0")?"No":display(value);}
  function normalize(value){return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
  function closeRecord(){
    if($("record-dialog").open)$("record-dialog").close();
    selectedRecord=null;part=0;$("record-field").replaceChildren();$("field-value").textContent="";
  }
  function paintField(){
    if(!selectedRecord)return;
    const [label,field]=selectedRecord.section.columns[Number($("record-field").value)]||selectedRecord.section.columns[0];
    const chars=Array.from(cellValue(selectedRecord.row,field)), size=120;
    const total=Math.max(1,Math.ceil(chars.length/size));part=Math.max(0,Math.min(part,total-1));
    $("field-value").textContent=chars.slice(part*size,(part+1)*size).join("");
    $("field-pagination").hidden=total===1;$("field-page").textContent=(part+1)+" / "+total;
    $("previous-field-part").disabled=part===0;$("next-field-part").disabled=part>=total-1;
  }
  function openRecord(section,row){
    if(!token)return;
    selectedRecord={section,row};part=0;
    $("record-title").textContent="Detalle · "+section.title;$("record-field").replaceChildren();
    section.columns.forEach(([label],i)=>{const option=node("option",label);option.value=String(i);$("record-field").append(option);});
    $("record-field").value="0";paintField();$("record-dialog").showModal();
  }
  function capacity(){
    const height=$("tables").clientHeight;
    return height>0?Math.max(1,Math.min(12,Math.floor((height-52)/44))):4;
  }
  function paint(section,rows,error){
    const panel=node("section");panel.className="table-panel";
    if(error){panel.append(node("p",error));$("tables").append(panel);return;}
    if(!rows.length){panel.append(node("p","No hay registros para mostrar."));$("tables").append(panel);return;}
    const wrap=node("div");wrap.className="table-wrap";const table=node("table"),head=node("thead"),header=node("tr"),body=node("tbody");
    for(const [label] of section.columns){const th=node("th",label);th.scope="col";header.append(th);}
    const actionHead=node("th","Detalle");actionHead.className="record-action";actionHead.scope="col";header.append(actionHead);
    head.append(header);
    for(const row of rows){
      const tr=node("tr");for(const [,field] of section.columns){const td=node("td");const span=node("span",cellValue(row,field));span.className="cell-text";td.append(span);tr.append(td);}
      const td=node("td");td.className="record-action";const button=node("button","Ver");button.className="secondary record-open";button.type="button";
      button.setAttribute("aria-label","Ver todos los campos del registro");button.addEventListener("click",()=>openRecord(section,row));td.append(button);tr.append(td);body.append(tr);
    }
    table.append(head,body);wrap.append(table);panel.append(wrap);$("tables").append(panel);
  }
  function paintOverview(){
    $("summary").replaceChildren();$("assignment-summary").replaceChildren();
    records.forEach((entry,i)=>{
      const metric=node("button");metric.type="button";metric.className="metric";
      metric.append(node("strong",entry.error?"—":String(entry.rows.length)),node("span",sections[i].title));
      metric.addEventListener("click",()=>selectView(String(i),true));$("summary").append(metric);
    });
    const panel=$("assignment-summary");panel.append(node("h3","Estado de las asignaciones"));
    const entry=records[3];
    if(!entry||entry.error){panel.append(node("p","Consulta de asignaciones no disponible."));return;}
    const grid=node("div");grid.className="assignment-grid";
    const counts={vigente:0,finalizada:0,otro:0};
    for(const row of entry.rows){const state=String(row.estado??"").trim().toLowerCase();if(state==="vigente")counts.vigente++;else if(state==="finalizada")counts.finalizada++;else counts.otro++;}
    for(const [label,count] of [["Vigentes",counts.vigente],["Finalizadas",counts.finalizada],["Otro estado",counts.otro]]){const item=node("div");item.append(node("strong",String(count)),node("span",label));grid.append(item);}
    panel.append(grid);
  }
  function paintDetail(){
    $("tables").replaceChildren();$("pagination").hidden=true;
    const i=Number(view),entry=records[i],section=sections[i];
    if(!section||!entry){$("record-count").textContent="Consulta no disponible.";return;}
    if(entry.error){$("record-count").textContent="Consulta no disponible.";$("record-filter").disabled=true;$("clear-filter").disabled=true;paint(section,[],entry.error);return;}
    $("record-filter").disabled=false;$("clear-filter").disabled=false;
    const q=normalize($("record-filter").value.trim());
    const rows=q?entry.rows.filter(row=>section.columns.some(([,field])=>normalize(cellValue(row,field)).includes(q))):entry.rows;
    const oldFirst=page*pageSize, nextSize=capacity();if(nextSize!==pageSize){pageSize=nextSize;page=Math.floor(oldFirst/pageSize);}
    const total=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.max(0,Math.min(page,total-1));
    const first=page*pageSize,last=Math.min(rows.length,first+pageSize);
    $("record-count").textContent=(rows.length?(first+1)+"–"+last:"0")+" de "+rows.length+" coincidencias ("+entry.rows.length+" recibidos)";
    $("pagination").hidden=rows.length===0;$("page-number").textContent=(page+1)+" / "+total;
    $("previous-page").disabled=page===0;$("next-page").disabled=page>=total-1;
    paint(section,rows.slice(first,last));
  }
  function selectView(next,focus=false){
    if(!token||records.length!==sections.length||!["overview","0","1","2","3","4","5"].includes(next))return;
    closeRecord();view=next;page=0;$("view-select").value=next;$("record-filter").value="";$("tables").replaceChildren();$("record-count").textContent="";
    for(const button of menu){if(button.dataset.view===view)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");}
    const overview=view==="overview";$("overview").hidden=!overview;$("detail").hidden=overview;
    $("view-title").textContent=overview?"Dashboard":sections[Number(view)].title;
    if(overview)paintOverview();else paintDetail();
    if(focus)$("view-title").focus();
  }
  async function load(){
    if(!token)return;
    const ctx=begin();clean();$("refresh").disabled=true;status("Consultando registros administrativos…");
    const results=await Promise.allSettled(sections.map(s=>request(s.path,ctx)));
    if(ctx.id!==generation)return;
    if(results.some(r=>r.status==="rejected"&&[401,403].includes(r.reason?.code))){reset("Sesión no autorizada o vencida. Vuelve a iniciar sesión.",true);return;}
    let failed=0;
    records=results.map(r=>{
      if(r.status==="fulfilled"&&Array.isArray(r.value)&&r.value.every(x=>x&&typeof x==="object"&&!Array.isArray(x)))return {rows:r.value,error:null};
      failed++;return {rows:[],error:r.status==="rejected"&&r.reason?.code?"Consulta no disponible (HTTP "+r.reason.code+").":"No se recibió una lista válida de la API."};
    });
    $("dashboard").hidden=false;paintOverview();selectView(view);
    $("refresh").disabled=false;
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
      token=data.access_token;document.body.classList.add("authenticated");$("admin-login").hidden=true;$("session-actions").hidden=false;
      await load();
    }catch(error){
      if(ctx.id!==generation)return;
      const code=error?.code;
      reset(code===401||code===403?"Acceso administrativo rechazado (HTTP "+code+"). Verifica tu cuenta; no se reintentará automáticamente.":code===429?"Demasiados intentos (HTTP 429). No sigas intentando.":code?"Inicio de sesión no disponible (HTTP "+code+").":"No se pudo verificar el acceso. Comprueba la conexión y la configuración de la API.",true);
    }finally{credentials.password="";if(ctx.id===generation)$("enter").disabled=false;}
  });
  for(const button of menu)button.addEventListener("click",()=>selectView(button.dataset.view,true));
  $("record-filter").addEventListener("input",()=>{page=0;if(token&&view!=="overview"&&records.length)paintDetail();});
  $("clear-filter").addEventListener("click",()=>{page=0;$("record-filter").value="";if(token&&view!=="overview"&&records.length)paintDetail();$("record-filter").focus();});
  $("view-select").addEventListener("change",()=>selectView($("view-select").value,true));
  $("previous-page").addEventListener("click",()=>{if(token&&page>0){page--;paintDetail();}});
  $("next-page").addEventListener("click",()=>{if(token&&!$("next-page").disabled){page++;paintDetail();}});
  $("record-field").addEventListener("change",()=>{part=0;paintField();});
  $("previous-field-part").addEventListener("click",()=>{part--;paintField();});
  $("next-field-part").addEventListener("click",()=>{part++;paintField();});
  $("close-record").addEventListener("click",closeRecord);
  $("record-dialog").addEventListener("close",()=>{if($("record-dialog").open)return;selectedRecord=null;part=0;$("record-field").replaceChildren();$("field-value").textContent="";});
  const fit=()=>{if(token&&view!=="overview"&&records.length&&capacity()!==pageSize)paintDetail();};
  if(typeof ResizeObserver!=="undefined")new ResizeObserver(fit).observe($("tables"));
  window.addEventListener("resize",fit);
  $("refresh").addEventListener("click",load);
  $("logout").addEventListener("click",()=>reset("Sesión administrativa cerrada."));
  window.addEventListener("pagehide",()=>reset("Sesión administrativa cerrada."));
})();
