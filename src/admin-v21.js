"use strict";
(() => {
  const API = "https://vehiculo-iot.duckdns.org/v43";
  const $ = id => document.getElementById(id);
  const sections = [
    {title:"Modelos",path:"/admin/modelos",columns:[["ID","id_modelo"],["Nombre","nombre"],["Código","codigo"],["Descripción","descripcion"],["Activo","activo"]]},
    {title:"Vehículos",path:"/admin/unidades",columns:[["ID unidad","id_unidad"],["Identificador","identificador"],["Modelo","modelo"],["Estado comercial","estado_comercial"]],extra:[["ID vehículo","id_vehiculo"],["Nombre del vehículo","vehiculo"],["ID modelo","id_modelo"],["Fecha de registro","fecha_registro"]]},
    {title:"Clientes",path:"/admin/clientes",columns:[["ID","id_usuario"],["Nombre","nombre"],["Correo","correo"],["Activo","activo"]]},
    {title:"Asignaciones",path:"/admin/asignaciones",columns:[["Unidad comercial","identificador"],["Cliente","cliente"],["Inicio","fecha_inicio"],["Estado","estado"]],extra:[["ID asignación","id_asignacion"],["ID vehículo","id_vehiculo"],["ID cliente","id_cliente"],["Fin","fecha_fin"],["Observaciones","observaciones"]]},
    {title:"Demostraciones",path:"/admin/demos",columns:[["ID","id_demo"],["Nombre","nombre"],["Vehículo",r=>r.vehiculo??r.id_vehiculo],["Activo","activo"]],extra:[["ID vehículo","id_vehiculo"],["Descripción","descripcion"]]},
    {title:"Auditoría (hasta 50)",path:"/admin/auditoria?limite=50",columns:[["Fecha","fecha_hora"],["Actor","actor"],["Acción","accion"],["Recurso","recurso"],["Resultado","resultado"]],extra:[["ID auditoría","id_auditoria"],["ID actor","id_usuario"],["ID recurso","id_recurso"]]}
  ];
  let token = null, generation = 0, controller = null;
  let records = [], view = "overview", page = 0, pageSize = 4, selectedRecord = null, part = 0;
  let modelDraft=null, modelStep=0, modelSaving=false;
  // B1: la API comprueba unidades y capacidades antes de cambiar el estado.
  const MODEL_STATE_RELEASED=true;
  const isPilotModel=row=>validId(row?.id_modelo);
  function activeValue(v){return v===true||v===1||v==="1"?true:v===false||v===0||v==="0"?false:null;}
  function canChangeModelState(row){
    return MODEL_STATE_RELEASED&&isPilotModel(row)&&Boolean(token)&&view==="0"&&!modelSaving&&validId(row?.id_modelo)&&activeValue(row.activo)!==null&&Boolean(records[0]&&!records[0].error&&records[0].rows.includes(row)&&records[1]&&!records[1].error&&records[1].rows.every(u=>validId(u.id_modelo))&&!records[1].rows.some(u=>Number(u.id_modelo)===Number(row.id_modelo)));
  }
  let clientOpen=false,clientStep=0,clientSaving=false,clientEditRow=null,clientEditField=null;
  const CLIENT_NAME_RELEASED=true;
  const CLIENT_EMAIL_RELEASED=true;
  const PILOT_EMAILS=["cliente-v21@example.com","cliente-v23@example.com"];
  function administrativeClient(row){
    if(!validId(row?.id_usuario)||row.rol!=="usuario")return false;
    if(Number(row.id_usuario)===6)return PILOT_EMAILS.includes(row.correo);
    return rowsOK(5)&&records[5].rows.some(a=>a.accion==="CREAR"&&a.recurso==="cliente"&&a.resultado==="exito"&&validId(a.id_recurso)&&Number(a.id_recurso)===Number(row.id_usuario));
  }
  function clientEligible(row){return administrativeClient(row)&&validAssignments()&&!records[3].rows.some(a=>Number(a.id_cliente)===Number(row.id_usuario));}
  function isPilotClient(row){return clientEligible(row)&&activeValue(row.activo)===false;}
  function canEditClient(row){return CLIENT_NAME_RELEASED&&Boolean(token)&&view==="2"&&!clientSaving&&isPilotClient(row)&&Boolean(records[2]&&!records[2].error&&records[2].rows.includes(row));}
  function canEditClientEmail(row){return CLIENT_EMAIL_RELEASED&&canEditClient(row)&&Boolean(records[3]&&!records[3].error&&records[3].rows.every(a=>validId(a.id_cliente)&&["vigente","finalizada"].includes(a.estado))&&!records[3].rows.some(a=>Number(a.id_cliente)===Number(row.id_usuario)&&a.estado==="vigente"));}
  const CLIENT_ACCESS_RELEASED=true;
  let accessDraft=null,accessSaving=false;
  function isAccessPilot(row){return clientEligible(row)&&activeValue(row.activo)!==null;}
  function canChangeClientAccess(row){return CLIENT_ACCESS_RELEASED&&Boolean(token)&&view==="2"&&!accessSaving&&isAccessPilot(row)&&Boolean(records[2]&&!records[2].error&&records[2].rows.includes(row)&&records[3]&&!records[3].error&&records[3].rows.every(a=>validId(a.id_cliente)&&["vigente","finalizada"].includes(a.estado))&&!records[3].rows.some(a=>Number(a.id_cliente)===Number(row.id_usuario)));}
  // V26: gates independientes; no activar antes de validar las guardias del servidor.
  const UNIT_RELEASED=false, ASSIGNMENT_RELEASED=false;
  let commercialDraft=null,commercialSaving=false,commercialSerial=0,eligibleVehicles=[];
  const rowsOK=i=>Boolean(records[i]&&!records[i].error&&Array.isArray(records[i].rows));
  const validAssignments=()=>rowsOK(3)&&records[3].rows.every(a=>validId(a.id_vehiculo)&&validId(a.id_cliente)&&["vigente","finalizada"].includes(a.estado));
  const hasHistory=id=>records[3].rows.some(a=>Number(a.id_vehiculo)===Number(id));
  const activeModels=()=>rowsOK(0)?records[0].rows.filter(m=>validId(m.id_modelo)&&activeValue(m.activo)===true):[];
  const unitsSafe=()=>rowsOK(1)&&records[1].rows.every(u=>validId(u.id_unidad)&&validId(u.id_vehiculo)&&validId(u.id_modelo)&&["disponible","inactivo","asignado","exhibicion"].includes(u.estado_comercial));
  const baseCommercial=()=>Boolean(token)&&!commercialSaving&&unitsSafe()&&validAssignments();
  const freeUnits=()=>baseCommercial()?records[1].rows.filter(u=>u.estado_comercial==="disponible"&&!hasHistory(u.id_vehiculo)&&activeModels().some(m=>Number(m.id_modelo)===Number(u.id_modelo))):[];
  const activeClients=()=>rowsOK(2)?records[2].rows.filter(c=>validId(c.id_usuario)&&Number(c.id_usuario)!==6&&c.rol==="usuario"&&activeValue(c.activo)===true):[];
  function canChangeUnit(row){return UNIT_RELEASED&&view==="1"&&baseCommercial()&&records[1].rows.includes(row)&&["inactivo","disponible"].includes(row.estado_comercial)&&!hasHistory(row.id_vehiculo)&&activeModels().some(m=>Number(m.id_modelo)===Number(row.id_modelo));}
  const DEMO_DRAFT_RELEASED=false;
  const B1_SEQUENCE_RELEASED=false;
  let demoDraft=null,demoDraftSaving=false;
  const draftUnits=()=>baseCommercial()?records[1].rows.filter(u=>u.estado_comercial==="inactivo"&&!hasHistory(u.id_vehiculo)&&activeModels().some(m=>Number(m.id_modelo)===Number(u.id_modelo))):[];
  const canDraft=()=>DEMO_DRAFT_RELEASED&&view==="4"&&Boolean(token)&&!demoDraftSaving&&rowsOK(4)&&draftUnits().length>0;
  const canEditDraft=row=>canDraft()&&records[4].rows.includes(row)&&validId(row.id_demo)&&activeValue(row.activo)===false&&draftUnits().some(u=>Number(u.id_vehiculo)===Number(row.id_vehiculo));
  let demoRead=null,demoReadSerial=0,demoRows=[],demoPage=0;
  const menu = Array.from($("admin-menu").querySelectorAll("button[data-view]"));
  const allowed = new Set([...sections.map(s=>s.path),"/admin/unidades/elegibles"]);
  function node(tag,value){const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;}
  function status(message,error=false){$("status").textContent=message;$("status").dataset.error=String(error);}
  function clean(){ $("check-eligible").hidden=true;closeDemoDraft(true);$("new-demo-draft").hidden=true;$("new-unit").hidden=true;$("new-assignment").hidden=true;closeCommercial(true);closeAccess(true);closeClient(true);closeModel(true);closeRecord();$("new-client").hidden=true;$("new-model").hidden=true;page=0;records=[];$("pagination").hidden=true;$("summary").replaceChildren();$("tables").replaceChildren();$("assignment-summary").replaceChildren();$("record-filter").value="";$("record-count").textContent="";$("dashboard").hidden=true; }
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
    closeDemo();
    if($("record-dialog").open)$("record-dialog").close();
    selectedRecord=null;part=0;$("record-field").replaceChildren();$("field-value").textContent="";
  }
  function detailColumns(section){return [...section.columns,...(section.extra??[])];}
  function paintField(){
    if(!selectedRecord)return;
    const fields=detailColumns(selectedRecord.section);
    const [label,field]=fields[Number($("record-field").value)]||fields[0];
    const chars=Array.from(cellValue(selectedRecord.row,field)), size=120;
    const total=Math.max(1,Math.ceil(chars.length/size));part=Math.max(0,Math.min(part,total-1));
    $("field-value").textContent=chars.slice(part*size,(part+1)*size).join("");
    $("field-pagination").hidden=total===1;$("field-page").textContent=(part+1)+" / "+total;
    $("previous-field-part").disabled=part===0;$("next-field-part").disabled=part>=total-1;
  }
  function openRecord(section,row){
    if(!token)return;
    selectedRecord={section,row};part=0;
    $("edit-model").hidden=section!==sections[0]||!validId(row.id_modelo);
    const toggle=$("change-model-state");
    toggle.hidden=section!==sections[0]||!validId(row.id_modelo)||activeValue(row.activo)===null;
    toggle.textContent=activeValue(row.activo)===true?"Desactivar":"Activar";
    toggle.disabled=!canChangeModelState(row);
    toggle.title=!MODEL_STATE_RELEASED?"Pendiente de protección del servidor":toggle.disabled?"Cambio no disponible; verifica unidades y datos":"Solicitar cambio de estado";
    $("edit-client").hidden=section!==sections[2]||!isPilotClient(row);
    $("edit-client").disabled=!canEditClient(row);
    $("edit-client").title=CLIENT_NAME_RELEASED?"Editar nombre de cliente inactivo sin historial":"Pendiente de publicar backend V23.2A";
    $("edit-client-email").hidden=section!==sections[2]||!isPilotClient(row);
    $("edit-client-email").disabled=!canEditClientEmail(row);
    $("edit-client-email").title=CLIENT_EMAIL_RELEASED?"Editar correo de cliente inactivo sin historial":"Pendiente de publicar backend V23.2B";
    const access=$("change-client-access");
    access.hidden=section!==sections[2]||!isAccessPilot(row);
    access.textContent=activeValue(row.activo)===true?"Desactivar cliente":"Activar cliente";
    access.disabled=!canChangeClientAccess(row);
    access.title=CLIENT_ACCESS_RELEASED?"Cambiar acceso de cuenta administrativa sin historial; el servidor confirma elegibilidad":"Pendiente de publicar y validar backend V23.2C";
    const unitAction=$("change-unit-state");
    unitAction.hidden=section!==sections[1];
    unitAction.disabled=!canChangeUnit(row);
    unitAction.title=!UNIT_RELEASED?"Pendiente de validación integral del servidor":unitAction.disabled?"Unidad no elegible; requiere ausencia de asignaciones y modelo activo":"Cambiar disponibilidad";
    unitAction.textContent=row.estado_comercial==="inactivo"?"Habilitar unidad":"Inactivar unidad";
    $("edit-demo-draft").hidden=section!==sections[4]||activeValue(row.activo)!==false;
    $("edit-demo-draft").disabled=!canEditDraft(row);
    $("read-demo").hidden=section!==sections[4]||!validId(row.id_demo);
    $("edit-sequence").hidden=section!==sections[4]||activeValue(row.activo)!==false;
    $("edit-sequence").disabled=!B1_SEQUENCE_RELEASED||!canEditDraft(row);
    $("record-title").textContent="Detalle · "+section.title;$("record-field").replaceChildren();
    detailColumns(section).forEach(([label],i)=>{const option=node("option",label);option.value=String(i);$("record-field").append(option);});
    $("record-field").value="0";paintField();$("record-dialog").showModal();
  }
  function validId(value){return (typeof value==="number"||typeof value==="string"&&/^[1-9][0-9]*$/.test(value))&&Number.isSafeInteger(Number(value))&&Number(value)>0;}
  function closeDemoDraft(force=false){
    if(demoDraftSaving&&!force)return;
    demoDraft=null;demoDraftSaving=false;
    for(const id of ["demo-draft-name","demo-draft-description"])$(id).value="";
    $("demo-draft-vehicle").replaceChildren();$("demo-draft-confirm").checked=false;
    $("demo-draft-message").textContent="";$("demo-draft-save").disabled=false;$("demo-draft-cancel").disabled=false;
    if($("demo-draft-dialog").open)$("demo-draft-dialog").close();
  }
  function openDemoDraft(row=null){
    if(!canDraft()||(row&&!canEditDraft(row)))return;
    closeRecord();closeDemoDraft(true);demoDraft={row};
    $("demo-draft-title").textContent=row?"Editar borrador #"+row.id_demo:"Nueva demostración inactiva";
    fillChoices("demo-draft-vehicle",draftUnits(),"id_vehiculo",u=>u.identificador);
    $("demo-draft-vehicle").disabled=Boolean(row);
    if(row){$("demo-draft-vehicle").value=String(row.id_vehiculo);$("demo-draft-name").value=String(row.nombre??"");$("demo-draft-description").value=String(row.descripcion??"");}
    $("demo-draft-dialog").showModal();
  }
  async function saveDemoDraft(event){
    event.preventDefault();
    if(!demoDraft||!canDraft()||!$("demo-draft-dialog").open)return;
    const row=demoDraft.row,vehicle=Number($("demo-draft-vehicle").value),nombre=$("demo-draft-name").value.trim(),descripcion=$("demo-draft-description").value.trim()||null;
    if(!nombre||Array.from(nombre).length>80||(descripcion&&Array.from(descripcion).length>255)||!draftUnits().some(u=>Number(u.id_vehiculo)===vehicle)||(row&&(!canEditDraft(row)||Number(row.id_vehiculo)!==vehicle))||!$("demo-draft-confirm").checked){
      $("demo-draft-message").textContent="Revisa los datos y confirma el borrador inactivo.";return;
    }
    const ctx=begin();demoDraftSaving=true;$("demo-draft-save").disabled=true;$("demo-draft-cancel").disabled=true;
    let id=null,accepted=false,message="Borrador no confirmado. Consulta el listado antes de reintentar.";
    try{
      const response=await fetch(API+"/admin/demos"+(row?"/"+Number(row.id_demo):""),{method:row?"PUT":"POST",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(row?{nombre,descripcion,activo:false}:{id_vehiculo:vehicle,nombre,descripcion}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada.",true);return;}
      if(!response.ok)message="Borrador no confirmado (HTTP "+response.status+"). No se reintentará automáticamente.";
      else{const data=await response.json();if(ctx.id!==generation)return;id=data?.id_demo;accepted=validId(id)&&data?.activo===false&&(!row||Number(id)===Number(row.id_demo));}
    }catch(e){if(ctx.id!==generation)return;}
    if(ctx.id!==generation)return;
    closeDemoDraft(true);const next=generation+1;await load();
    if(!token||generation!==next)return;
    const found=rowsOK(4)?records[4].rows.filter(d=>Number(d.id_demo)===Number(id)):[];
    const ok=accepted&&found.length===1&&Number(found[0].id_vehiculo)===vehicle&&activeValue(found[0].activo)===false&&found[0].nombre===nombre&&(found[0].descripcion??null)===descripcion;
    status(ok?"Borrador inactivo confirmado mediante nueva consulta.":message,!ok);
  }
  $("new-demo-draft").addEventListener("click",()=>openDemoDraft());
  $("edit-demo-draft").addEventListener("click",()=>{if(selectedRecord?.section===sections[4])openDemoDraft(selectedRecord.row);});
  $("demo-draft-form").addEventListener("submit",saveDemoDraft);
  $("demo-draft-cancel").addEventListener("click",()=>closeDemoDraft());
  $("demo-draft-dialog").addEventListener("cancel",e=>{e.preventDefault();closeDemoDraft();});
  function closeDemo(){
    closeSequence();
    demoReadSerial++;
    if(demoRead)demoRead.abort();
    demoRead=null;demoRows=[];demoPage=0;
    if($("demo-dialog").open)$("demo-dialog").close();
    $("demo-fields").replaceChildren();$("demo-message").textContent="";$("demo-page").textContent="";$("demo-pager").hidden=true;
  }
  function paintDemo(){
    $("demo-fields").replaceChildren();
    $("demo-pager").hidden=demoRows.length===0;
    $("demo-page").textContent=demoRows.length?(demoPage+1)+" / "+demoRows.length:"";
    $("demo-prev").disabled=demoPage===0;$("demo-next").disabled=demoPage>=demoRows.length-1;
    if(!demoRows.length)return;
    const row=demoRows[demoPage];
    for(const [label,field] of [["Orden","orden"],["Comando registrado","id_comando"],["Duración registrada (ms)","duracion_ms"],["Pausa registrada (ms)","pausa_ms"]]){
      const pair=node("div"),term=node("dt",label),value=node("dd",display(row[field]));pair.append(term,value);$("demo-fields").append(pair);
    }
  }
  async function readDemo(){
    if(!token||view!=="4"||selectedRecord?.section!==sections[4]||!validId(selectedRecord.row.id_demo))return;
    const row=selectedRecord.row;
    if(records[4]?.error||!records[4]?.rows.includes(row))return;
    const id=Number(row.id_demo);closeRecord();
    const serial=++demoReadSerial,session=generation,ctrl=new AbortController();demoRead=ctrl;
    $("demo-title").textContent="Secuencia registrada · DEMO #"+id;$("demo-message").textContent="Consultando…";
    $("demo-dialog").showModal();
    try{
      const response=await fetch(API+"/admin/demos/"+id+"/movimientos",{method:"GET",headers:{Accept:"application/json",Authorization:"Bearer "+token},credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctrl.signal});
      if(serial!==demoReadSerial||session!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión administrativa no autorizada.",true);return;}
      if(!response.ok)throw new HttpError(response.status);
      const data=await response.json();
      if(serial!==demoReadSerial||session!==generation)return;
      const rows=Array.isArray(data)?data:data?.movimientos;
      if(!Array.isArray(rows)||!rows.every(r=>r&&typeof r==="object"&&!Array.isArray(r)&&validId(r.id_comando)&&Number.isFinite(Number(r.duracion_ms))&&r.duracion_ms!=null&&Number.isFinite(Number(r.pausa_ms))&&r.pausa_ms!=null))throw new Error("Formato no reconocido");
      demoRows=rows;demoPage=0;
      $("demo-message").textContent=rows.length?rows.length+" movimiento(s) registrado(s). Solo consulta.":"La API no devolvió movimientos.";
      paintDemo();
    }catch(error){if(serial!==demoReadSerial||session!==generation)return;$("demo-message").textContent="Consulta no disponible"+(error.code?" (HTTP "+error.code+")":"")+". No se ha enviado ningún comando.";}
    finally{if(serial===demoReadSerial)demoRead=null;}
  }
  let sequence=null,sequenceSerial=0,sequenceBusy=false;
  function closeSequence(){
    sequenceSerial++;sequence=null;sequenceBusy=false;
    if($("sequence-dialog").open)$("sequence-dialog").close();
    $("sequence-command").replaceChildren();$("sequence-steps").replaceChildren();$("sequence-confirm").checked=false;$("sequence-message").textContent="";
  }
  function sequenceValid(steps,commands){
    return Array.isArray(steps)&&steps.length>=1&&steps.length<=20&&steps.every(p=>{const c=commands.find(x=>Number(x.id_comando)===p.id_comando);return c&&Number.isInteger(p.duracion_ms)&&p.duracion_ms>=100&&p.duracion_ms<=Math.min(500,Number(c.duracion_maxima_ms))&&Number.isInteger(p.pausa_ms)&&p.pausa_ms>=0&&p.pausa_ms<=1000;});
  }
  function paintSequence(){
    $("sequence-steps").replaceChildren();
    if(!sequence)return;
    sequence.steps.forEach((p,i)=>{const item=node("li",String(i+1)+". "+(sequence.commands.find(c=>Number(c.id_comando)===p.id_comando)?.nombre??"Comando no disponible")+" · "+p.duracion_ms+" ms · pausa "+p.pausa_ms+" ms ");const b=node("button","Quitar");b.type="button";b.disabled=sequenceBusy;b.addEventListener("click",()=>{if(sequenceBusy||!sequence)return;sequence.steps.splice(i,1);$("sequence-confirm").checked=false;paintSequence();});item.append(b);$("sequence-steps").append(item);});
    $("sequence-add").disabled=sequenceBusy||sequence.steps.length>=20||!sequence.commands.length;
    $("sequence-save").disabled=sequenceBusy||!sequenceValid(sequence.steps,sequence.commands);
  }
  async function openSequence(){
    const row=selectedRecord?.row;
    if(!B1_SEQUENCE_RELEASED||selectedRecord?.section!==sections[4]||!canEditDraft(row))return;
    closeRecord();closeSequence();const id=Number(row.id_demo),serial=sequenceSerial,session=generation;
    $("sequence-message").textContent="Consultando comandos permitidos…";$("sequence-dialog").showModal();$("sequence-add").disabled=true;$("sequence-save").disabled=true;
    try{
      const response=await fetch(API+"/admin/demos/"+id+"/editor-datos",{method:"GET",headers:{Accept:"application/json",Authorization:"Bearer "+token},credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
      if(serial!==sequenceSerial||session!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada.",true);return;}
      if(!response.ok)throw new Error("Consulta rechazada");
      const d=await response.json();
      if(serial!==sequenceSerial||session!==generation)return;
      if(Number(d?.demo?.id_demo)!==id||Number(d.demo.id_vehiculo)!==Number(row.id_vehiculo)||activeValue(d.demo.activo)!==false||!Array.isArray(d.comandos)||!d.comandos.every(c=>validId(c.id_comando)&&typeof c.nombre==="string"&&Number.isInteger(Number(c.duracion_maxima_ms))&&Number(c.duracion_maxima_ms)>=100)||new Set(d.comandos.map(c=>Number(c.id_comando))).size!==d.comandos.length||!Array.isArray(d.movimientos))throw new Error("Datos no válidos");
      const steps=d.movimientos.map(p=>({id_comando:Number(p.id_comando),duracion_ms:Number(p.duracion_ms),pausa_ms:Number(p.pausa_ms)}));
      if(steps.length&&!sequenceValid(steps,d.comandos))throw new Error("Secuencia existente fuera de límites; requiere revisión");
      sequence={row,id,commands:d.comandos,steps};
      fillChoices("sequence-command",sequence.commands,"id_comando",c=>c.nombre+" (máx. "+Math.min(500,Number(c.duracion_maxima_ms))+" ms)");
      $("sequence-message").textContent="Borrador inactivo. Guardar no ejecuta movimientos.";paintSequence();
    }catch(e){if(serial===sequenceSerial&&session===generation)$("sequence-message").textContent="Editor no disponible. No se modificó la secuencia.";}
  }
  $("sequence-add").addEventListener("click",()=>{
    if(!sequence||sequenceBusy||sequence.steps.length>=20)return;
    const step={id_comando:Number($("sequence-command").value),duracion_ms:Number($("sequence-duration").value),pausa_ms:Number($("sequence-pause").value)};
    if(!sequenceValid([step],sequence.commands)){$("sequence-message").textContent="Paso fuera de los límites autorizados.";return;}
    sequence.steps.push(step);$("sequence-confirm").checked=false;paintSequence();
  });
  $("sequence-form").addEventListener("submit",async event=>{
    event.preventDefault();
    if(!B1_SEQUENCE_RELEASED||!sequence||sequenceBusy||!canEditDraft(sequence.row)||!sequenceValid(sequence.steps,sequence.commands)||!$("sequence-confirm").checked)return;
    const {id,steps}=sequence,ctx=begin(),serial=sequenceSerial;
    sequenceBusy=true;paintSequence();let accepted=false;
    try{
      const response=await fetch(API+"/admin/demos/"+id+"/guardar-movimientos",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({movimientos:steps}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(serial!==sequenceSerial||ctx.id!==generation)return;
      if(response.status===401){reset("Sesión no autorizada.",true);return;}
      if(response.ok){const d=await response.json();accepted=Number(d?.id_demo)===id&&d.movimientos_guardados===steps.length&&d.ejecutado_fisicamente===false;}
    }catch(e){}
    if(serial!==sequenceSerial||ctx.id!==generation)return;
    closeSequence();await load();if(token&&view==="4")status(accepted?"Guardado informado por la API. Consulta la secuencia para verificar sus pasos.":"Guardado no confirmado. Consulta antes de reintentar.",!accepted);
  });
  $("edit-sequence").addEventListener("click",openSequence);
  $("sequence-close").addEventListener("click",closeSequence);
  $("sequence-dialog").addEventListener("cancel",e=>{e.preventDefault();closeSequence();});
  $("read-demo").addEventListener("click",readDemo);
  $("demo-close").addEventListener("click",closeDemo);
  $("demo-dialog").addEventListener("cancel",event=>{event.preventDefault();closeDemo();});
  $("demo-prev").addEventListener("click",()=>{if(demoPage>0){demoPage--;paintDemo();}});
  $("demo-next").addEventListener("click",()=>{if(demoPage<demoRows.length-1){demoPage++;paintDemo();}});
  function closeModel(force=false){
    if(modelSaving&&!force)return;
    modelSaving=false;modelDraft=null;modelStep=0;
    if($("model-dialog").open)$("model-dialog").close();
    for(const id of ["model-code","model-name","model-desc"])$(id).value="";
    $("model-message").textContent="";$("model-review").textContent="";
  }
  function modelSteps(){return modelDraft?.stateChange?["review"]:modelDraft?.id?["name","desc","review"]:["code","name","desc","review"];}
  function renderModelStep(){
    if(!modelDraft)return;
    const steps=modelSteps(),step=steps[modelStep];
    for(const field of ["code","name","desc","review"])$("model-"+field+"-row").hidden=step!==field;
    $("model-step").textContent="Paso "+(modelStep+1)+" de "+steps.length;
    $("model-back").disabled=modelStep===0||modelSaving;
    $("model-next").disabled=modelSaving;$("cancel-model").disabled=modelSaving;
    $("model-next").textContent=step==="review"?(modelDraft.stateChange?"Confirmar cambio":"Guardar modelo"):"Siguiente";
    if(step==="review"&&modelDraft.stateChange)$("model-review").textContent=(modelDraft.target?"Activar":"Desactivar")+" modelo #"+modelDraft.id+" · "+modelDraft.name+". Cambiará su visibilidad comercial. El servidor debe validar las dependencias.";
    else if(step==="review")$("model-review").textContent=modelDraft.id?"Modelo #"+modelDraft.id+" · "+$("model-name").value.trim()+". El código y el estado no cambiarán.":"Código: "+$("model-code").value.trim().toUpperCase()+" · "+$("model-name").value.trim()+". Estado: inactivo."
    $("model-message").textContent="";
  }
  function openModel(row=null){
    if(!token||view!=="0"||records[0]?.error||!records[0]||modelSaving)return;
    if(row&&(!validId(row.id_modelo)||!records[0].rows.includes(row)))return;
    closeRecord();closeModel(true);
    modelDraft={id:row?Number(row.id_modelo):null,original:row?{nombre:row.nombre,descripcion:row.descripcion}:null};
    $("model-title").textContent=row?"Editar modelo #"+modelDraft.id:"Nuevo modelo";
    $("model-code").value=row?String(row.codigo??""):"";
    $("model-name").value=row?String(row.nombre??""):"";
    $("model-desc").value=row?String(row.descripcion??""):"";
    renderModelStep();$("model-dialog").showModal();
  }
  function openModelState(){
    const row=selectedRecord?.row;
    if(selectedRecord?.section!==sections[0]||!canChangeModelState(row))return;
    const id=Number(row.id_modelo), target=!activeValue(row.activo), name=String(row.nombre??"").slice(0,100);
    closeRecord();closeModel(true);
    modelDraft={id,stateChange:true,target,name,row};
    $("model-title").textContent=target?"Activar modelo":"Desactivar modelo";
    renderModelStep();$("model-dialog").showModal();
  }
  function modelPayload(){
    if(!modelDraft)return null;
    if(modelDraft.stateChange){if(!canChangeModelState(modelDraft.row)||modelDraft.target===activeValue(modelDraft.row.activo))return {error:"Cambio no disponible. Actualiza los datos."};return {activo:modelDraft.target};}
    const code=$("model-code").value.trim().toUpperCase(),name=$("model-name").value.trim(),desc=$("model-desc").value;
    if(!modelDraft.id&&(!/^[A-Z0-9_-]{1,40}$/.test(code)))return {error:"El código debe tener 1 a 40 letras, números, guiones o guiones bajos."};
    if(!name||Array.from(name).length>100)return {error:"El nombre debe tener entre 1 y 100 caracteres."};
    if(Array.from(desc).length>500)return {error:"La descripción admite hasta 500 caracteres."};
    if(!modelDraft.id){
      if(records[0].rows.some(r=>String(r.codigo??"").toUpperCase()===code))return {error:"Ese código ya existe en el catálogo consultado."};
      return {codigo:code,nombre:name,descripcion:desc,activo:false};
    }
    const body={};
    if(name!==String(modelDraft.original.nombre??""))body.nombre=name;
    if(desc!==String(modelDraft.original.descripcion??""))body.descripcion=desc;
    return Object.keys(body).length?body:{error:"No hay cambios para guardar."};
  }
  async function saveModel(body){
    if(!token||!modelDraft||modelSaving||view!=="0")return;
    const stateChange=modelDraft.stateChange===true;
    if(stateChange&&(!canChangeModelState(modelDraft.row)||Object.keys(body).length!==1||body.activo!==modelDraft.target))return;
    const id=modelDraft.id,target=modelDraft.target,ctx=begin();
    const path=id?"/admin/modelos/"+id:"/admin/modelos";
    modelSaving=true;$("model-back").disabled=true;$("model-next").disabled=true;$("cancel-model").disabled=true;
    $("model-message").textContent="Guardando…";
    let message="",problem=false;
    try{
      const response=await fetch(API+path,{method:id?"PUT":"POST",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada. Vuelve a entrar y consulta el catálogo antes de intentar guardar.",true);return;}
      if(!response.ok){message=stateChange&&response.status===409?"Cambio rechazado por el servidor: dependencias asociadas.":"Guardado no confirmado (HTTP "+response.status+"). Revisa el catálogo antes de reintentar.";problem=true;}
      else{
        const data=await response.json();
        if(ctx.id!==generation)return;
        if(id&&Number.isInteger(data?.actualizados)&&data.actualizados>=0)message=data.actualizados?"Modelo actualizado según la API.":"La API no informó filas modificadas. Revisa el registro.";
        else if(!id&&validId(data?.id_modelo))message="Modelo #"+Number(data.id_modelo)+" registrado como inactivo según la API.";
        else{message="Respuesta de guardado no reconocida. Revisa el catálogo antes de reintentar.";problem=true;}
      }
    }catch(error){if(ctx.id!==generation)return;message="Resultado de guardado incierto. Revisa el catálogo; no se repetirá automáticamente.";problem=true;}
    if(ctx.id!==generation)return;
    closeModel(true);await load();
    if(token&&records.length&&view==="0"){
      if(records[0]?.error){message+=" No fue posible actualizar la lista; consulta de nuevo antes de guardar.";problem=true;}
      if(stateChange&&!problem){const matches=records[0].rows.filter(r=>Number(r.id_modelo)===id);if(matches.length===1&&activeValue(matches[0].activo)===target)message="Estado confirmado mediante nueva consulta: "+(target?"activo.":"inactivo.");else{message="Estado no confirmado por la nueva consulta. No reintentes sin verificar.";problem=true;}}
      status(message,problem);
    }
  }
  $("model-form").addEventListener("submit",event=>{
    event.preventDefault();if(!modelDraft||!token||modelSaving)return;
    const step=modelSteps()[modelStep];
    if(step==="code"&&!/^[A-Za-z0-9_-]{1,40}$/.test($("model-code").value.trim())){$("model-message").textContent="Código inválido: usa 1 a 40 letras, números, guiones o guiones bajos.";return;}
    if(step==="name"&&(!$("model-name").value.trim()||Array.from($("model-name").value.trim()).length>100)){$("model-message").textContent="Escribe un nombre válido (1 a 100 caracteres).";return;}
    if(step==="desc"&&Array.from($("model-desc").value).length>500){$("model-message").textContent="Máximo 500 caracteres.";return;}
    if(step!=="review"){modelStep++;renderModelStep();return;}
    const body=modelPayload();if(!body)return;if(body.error){$("model-message").textContent=body.error;return;}
    return saveModel(body);
  });
  $("model-back").addEventListener("click",()=>{if(modelDraft&&!modelSaving&&modelStep>0){modelStep--;renderModelStep();}});
  $("cancel-model").addEventListener("click",()=>closeModel());
  $("model-dialog").addEventListener("cancel",event=>{event.preventDefault();closeModel();});
  $("new-model").addEventListener("click",()=>openModel());
  $("edit-model").addEventListener("click",()=>{if(selectedRecord?.section===sections[0])openModel(selectedRecord.row);});
  $("change-model-state").addEventListener("click",openModelState);
  function clearAccessPassword(){
    $("access-password").value="";$("access-repeat").value="";
  }
  function closeAccess(force=false){
    if(accessSaving&&!force)return;
    accessDraft=null;accessSaving=false;clearAccessPassword();
    $("access-message").textContent="";
    $("access-submit").disabled=false;$("access-cancel").disabled=false;
    if($("access-dialog").open)$("access-dialog").close();
  }
  function openAccess(){
    const row=selectedRecord?.row;
    if(selectedRecord?.section!==sections[2]||!canChangeClientAccess(row))return;
    closeAccess(true);closeRecord();
    const target=!activeValue(row.activo);
    accessDraft={row,target};
    $("access-title").textContent=target?"Activar cliente":"Desactivar cliente";
    $("access-info").textContent="Cliente #"+Number(row.id_usuario)+" · "+String(row.nombre??"")+" · "+row.correo;
    $("access-password-row").hidden=!target;
    $("access-explanation").textContent=target?"Establece una contraseña nueva de al menos 12 caracteres y hasta 72 bytes UTF-8. No se enviará por correo.":"La cuenta quedará inactiva y su credencial se renovará. No se asignarán ni se moverán vehículos.";
    $("access-submit").textContent=target?"Confirmar activación":"Confirmar desactivación";
    $("access-dialog").showModal();
  }
  async function saveAccess(event){
    event.preventDefault();
    if(!accessDraft||!canChangeClientAccess(accessDraft.row)||!$("access-dialog").open)return;
    const {row,target}=accessDraft;
    if(activeValue(row.activo)!==!target)return;
    let password=$("access-password").value;
    if(target&&(Array.from(password).length<12||new TextEncoder().encode(password).length>72||!password.trim()||password.includes("\u0000")||password!==$("access-repeat").value)){
      $("access-message").textContent="Usa una contraseña válida de 12 caracteres como mínimo, hasta 72 bytes, y repítela exactamente.";
      return;
    }
    let body=target?JSON.stringify({password}):undefined;
    password="";clearAccessPassword();
    const ctx=begin();accessSaving=true;$("access-submit").disabled=true;$("access-cancel").disabled=true;$("access-message").textContent="Guardando…";
    let accepted=false,problem=true,message="Cambio de acceso no confirmado. Consulta los datos antes de reintentar.";
    try{
      const options={method:"POST",headers:{Accept:"application/json",Authorization:"Bearer "+token},credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal};
      if(target){options.headers["Content-Type"]="application/json";options.body=body;}
      const pending=fetch(API+"/admin/clientes/"+Number(row.id_usuario)+"/"+(target?"activar":"desactivar"),options);
      body=undefined;delete options.body;
      const response=await pending;
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada. Consulta clientes antes de volver a intentar.",true);return;}
      if(!response.ok)message="Cambio de acceso no confirmado (HTTP "+response.status+"). Consulta los datos antes de reintentar.";
      else{const data=await response.json();if(ctx.id!==generation)return;accepted=Number(data?.id_cliente)===Number(row.id_usuario)&&data?.activo===target;}
    }catch(e){if(ctx.id!==generation)return;}
    finally{body=undefined;clearAccessPassword();}
    if(ctx.id!==generation)return;
    closeAccess(true);const refreshGeneration=generation+1;await load();
    if(token&&generation===refreshGeneration&&view==="2"){
      const matches=records[2]&&!records[2].error?records[2].rows.filter(r=>Number(r.id_usuario)===Number(row.id_usuario)):[];
      if(accepted&&matches.length===1&&isAccessPilot(matches[0])&&activeValue(matches[0].activo)===target&&matches[0].correo===row.correo&&matches[0].nombre===row.nombre){
        message="Acceso confirmado mediante nueva consulta: "+(target?"activo.":"inactivo.");problem=false;
      }
      status(message,problem);
    }
  }
  $("change-client-access").addEventListener("click",openAccess);
  $("access-form").addEventListener("submit",saveAccess);
  $("access-cancel").addEventListener("click",()=>closeAccess());
  $("access-dialog").addEventListener("cancel",event=>{event.preventDefault();closeAccess();});
  $("access-dialog").addEventListener("close",()=>{if(!$("access-dialog").open&&!accessSaving)closeAccess(true);});
  function closeCommercial(force=false){
    if(commercialSaving&&!force)return;
    commercialSerial++;commercialDraft=null;commercialSaving=false;eligibleVehicles=[];
    for(const id of ["commercial-identifier","commercial-observations","commercial-review","commercial-message"]) {$(id).value="";$(id).textContent="";}
    for(const id of ["commercial-vehicle","commercial-model","commercial-client"])$(id).replaceChildren();
    $("commercial-submit").disabled=false;$("commercial-cancel").disabled=false;
    if($("commercial-dialog").open)$("commercial-dialog").close();
  }
  function fillChoices(id,rows,key,caption){
    const select=$(id);select.replaceChildren();const placeholder=node("option","Selecciona…");placeholder.value="";select.append(placeholder);
    for(const row of rows){const opt=node("option",caption(row));opt.value=String(row[key]);select.append(opt);}
    select.value="";
  }
  function commercialDisplay(mode){
    const row=commercialDraft?.row;
    $("commercial-title").textContent=mode==="unit"?"Registrar unidad":mode==="state"?"Cambiar disponibilidad":"Nueva asignación";
    $("commercial-vehicle-row").hidden=mode==="state";$("commercial-model-row").hidden=mode!=="unit";
    $("commercial-identifier-row").hidden=mode!=="unit";$("commercial-client-row").hidden=mode!=="assignment";$("commercial-observations-row").hidden=mode!=="assignment";
    $("commercial-note").textContent=mode==="unit"?"La unidad se registrará inactiva; no crea ni conecta hardware.":mode==="state"?"Solo se cambia el estado comercial. No se modifica el propietario ni se habilita control físico.":"Solo primera asignación, comprador activo y unidad disponible. Transferencias e historial requieren validación adicional.";
    $("commercial-review").textContent=mode==="state"?row.identificador+" · "+row.estado_comercial+" → "+(row.estado_comercial==="inactivo"?"disponible":"inactivo"):"";
    $("commercial-confirm").checked=false;$("commercial-message").textContent="";
    $("commercial-dialog").showModal();
  }
  async function openUnit(){
    if(!UNIT_RELEASED||view!=="1"||!baseCommercial()||!activeModels().length)return;
    closeCommercial(true);closeRecord();
    const serial=commercialSerial,ctx=begin();
    $("new-unit").disabled=true;
    try{
      const data=await request("/admin/unidades/elegibles",ctx);
      if(ctx.id!==generation||serial!==commercialSerial||view!=="1"||!token)return;
      if(!Array.isArray(data)||!data.every(v=>validId(v?.id_vehiculo))||new Set(data.map(v=>Number(v.id_vehiculo))).size!==data.length)throw new Error("Lista no válida");
      eligibleVehicles=data.filter(v=>!records[1].rows.some(u=>Number(u.id_vehiculo)===Number(v.id_vehiculo))&&!hasHistory(v.id_vehiculo));
      if(!eligibleVehicles.length){status("No existen vehículos elegibles para registrar una unidad.",true);return;}
      commercialDraft={mode:"unit"};
      fillChoices("commercial-vehicle",eligibleVehicles,"id_vehiculo",v=>String(v.id_vehiculo)+" · "+String(v.nombre??"Vehículo"));
      fillChoices("commercial-model",activeModels(),"id_modelo",m=>String(m.nombre??m.id_modelo));
      commercialDisplay("unit");
    }catch(e){if(ctx.id===generation&&serial===commercialSerial){if([401,403].includes(e.code))reset("Sesión no autorizada.",true);else status("No fue posible verificar los vehículos elegibles.",true);}}
    finally{if(ctx.id===generation&&serial===commercialSerial&&token&&view==="1")$("new-unit").disabled=!UNIT_RELEASED||!baseCommercial()||!activeModels().length;}
  }
  function openUnitState(){
    const row=selectedRecord?.row;
    if(selectedRecord?.section!==sections[1]||!canChangeUnit(row))return;
    closeCommercial(true);closeRecord();commercialDraft={mode:"state",row};commercialDisplay("state");
  }
  function openAssignment(){
    if(!ASSIGNMENT_RELEASED||view!=="3"||!baseCommercial()||!freeUnits().length||!activeClients().length)return;
    closeCommercial(true);closeRecord();commercialDraft={mode:"assignment"};
    fillChoices("commercial-vehicle",freeUnits(),"id_vehiculo",u=>u.identificador);
    fillChoices("commercial-client",activeClients(),"id_usuario",c=>c.nombre+" · #"+c.id_usuario);
    commercialDisplay("assignment");
  }
  function commercialRequest(){
    if(!commercialDraft||!baseCommercial())return null;
    const {mode,row}=commercialDraft,vehicle=Number($("commercial-vehicle").value),model=Number($("commercial-model").value),client=Number($("commercial-client").value);
    if(mode==="unit"&&UNIT_RELEASED&&view==="1"){
      const identificador=$("commercial-identifier").value.trim().toUpperCase();
      if(!eligibleVehicles.some(v=>Number(v.id_vehiculo)===vehicle)||hasHistory(vehicle)||records[1].rows.some(u=>Number(u.id_vehiculo)===vehicle||String(u.identificador).toUpperCase()===identificador)||!activeModels().some(m=>Number(m.id_modelo)===model)||!/^[A-Z0-9_-]{1,60}$/.test(identificador))return null;
      return {method:"POST",path:"/admin/unidades",body:{id_vehiculo:vehicle,id_modelo:model,identificador,estado_comercial:"inactivo"}};
    }
    if(mode==="state"&&canChangeUnit(row))return {method:"PUT",path:"/admin/unidades/"+Number(row.id_unidad),body:{estado_comercial:row.estado_comercial==="inactivo"?"disponible":"inactivo"},row};
    if(mode==="assignment"&&ASSIGNMENT_RELEASED&&view==="3"&&freeUnits().some(u=>Number(u.id_vehiculo)===vehicle)&&activeClients().some(c=>Number(c.id_usuario)===client)){
      const obs=$("commercial-observations").value.trim();if(Array.from(obs).length>255)return null;
      return {method:"POST",path:"/admin/asignaciones",body:{id_vehiculo:vehicle,id_usuario:client,observaciones:obs||null}};
    }
    return null;
  }
  async function saveCommercial(event){
    event.preventDefault();
    const req=commercialRequest();
    if(!req||!$("commercial-dialog").open||!$("commercial-confirm").checked){$("commercial-message").textContent="Verifica los datos y confirma la operación.";return;}
    const mode=commercialDraft.mode,ctx=begin();commercialSaving=true;$("commercial-submit").disabled=true;$("commercial-cancel").disabled=true;$("commercial-message").textContent="Guardando…";
    let accepted=false,id=null,message="Operación no confirmada. Consulta los datos antes de reintentar.";
    try{
      const response=await fetch(API+req.path,{method:req.method,headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(req.body),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada.",true);return;}
      if(!response.ok)message="Operación no confirmada (HTTP "+response.status+"). No se reintentará automáticamente.";
      else{const d=await response.json();if(ctx.id!==generation)return;id=mode==="unit"?d?.id_unidad:mode==="assignment"?d?.id_asignacion:req.row.id_unidad;accepted=validId(id)&&(mode!=="state"||d?.actualizados===1);}
    }catch(e){if(ctx.id!==generation)return;}
    if(ctx.id!==generation)return;
    closeCommercial(true);const next=generation+1;await load();
    if(!token||generation!==next)return;
    let verified=false;
    if(accepted&&mode==="unit"&&rowsOK(1)){const r=records[1].rows.filter(u=>Number(u.id_unidad)===Number(id));verified=r.length===1&&Number(r[0].id_vehiculo)===req.body.id_vehiculo&&Number(r[0].id_modelo)===req.body.id_modelo&&r[0].identificador===req.body.identificador&&r[0].estado_comercial==="inactivo";}
    if(accepted&&mode==="state"&&rowsOK(1)){const r=records[1].rows.filter(u=>Number(u.id_unidad)===Number(id));verified=r.length===1&&r[0].identificador===req.row.identificador&&Number(r[0].id_vehiculo)===Number(req.row.id_vehiculo)&&Number(r[0].id_modelo)===Number(req.row.id_modelo)&&r[0].estado_comercial===req.body.estado_comercial;}
    if(accepted&&mode==="assignment"&&rowsOK(3)&&rowsOK(1)){const r=records[3].rows.filter(a=>Number(a.id_asignacion)===Number(id));verified=r.length===1&&Number(r[0].id_vehiculo)===req.body.id_vehiculo&&Number(r[0].id_cliente)===req.body.id_usuario&&r[0].estado==="vigente"&&records[1].rows.some(u=>Number(u.id_vehiculo)===req.body.id_vehiculo&&u.estado_comercial==="asignado");}
    status(verified?"Operación comercial confirmada mediante nueva consulta.":message,!verified);
  }
  async function checkEligibility(){
    if(view!=="1"||!baseCommercial()||$("check-eligible").disabled)return;
    const ctx=begin(),serial=commercialSerial;
    $("check-eligible").disabled=true;status("Consultando elegibilidad comercial…");
    try{
      const data=await request("/admin/unidades/elegibles",ctx);
      if(ctx.id!==generation||serial!==commercialSerial||view!=="1"||!token)return;
      if(!Array.isArray(data)||!data.every(v=>validId(v?.id_vehiculo))||new Set(data.map(v=>Number(v.id_vehiculo))).size!==data.length||data.some(v=>records[1].rows.some(u=>Number(u.id_vehiculo)===Number(v.id_vehiculo))||hasHistory(v.id_vehiculo)))throw new Error("Lista inconsistente");
      status("Vehículos elegibles comercialmente: "+data.length+". Consulta de solo lectura; alta V26 pendiente de validación real.");
    }catch(e){
      if(ctx.id!==generation||serial!==commercialSerial||view!=="1")return;
      if([401,403].includes(e.code)){reset("Sesión no autorizada.",true);return;}
      status("No se pudo confirmar la elegibilidad comercial.",true);
    }finally{
      if(ctx.id===generation&&serial===commercialSerial&&view==="1"&&token)$("check-eligible").disabled=!baseCommercial();
    }
  }
  $("check-eligible").addEventListener("click",checkEligibility);
  $("new-unit").addEventListener("click",openUnit);
  $("change-unit-state").addEventListener("click",openUnitState);
  $("new-assignment").addEventListener("click",openAssignment);
  $("commercial-form").addEventListener("submit",saveCommercial);
  $("commercial-cancel").addEventListener("click",()=>closeCommercial());
  $("commercial-dialog").addEventListener("cancel",event=>{event.preventDefault();closeCommercial();});
  function closeClient(force=false){
    if(clientSaving&&!force)return;
    clientOpen=false;clientStep=0;clientSaving=false;clientEditRow=null;clientEditField=null;
    if($("client-dialog").open)$("client-dialog").close();
    $("client-name").value="";$("client-email").value="";$("client-message").textContent="";$("client-review").textContent="";
  }
  const clientName=()=>$("client-name").value.trim();
  const clientEmail=()=>$("client-email").value.trim().toLowerCase();
  function clientError(step){
    const name=clientName(),email=clientEmail();
    if(clientEditField==="correo"){
      if(!canEditClientEmail(clientEditRow))return "Edición de correo no disponible. Verifica los datos y las asignaciones.";
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||Array.from(email).length>150)return "Correo inválido.";
      if(Number(clientEditRow.id_usuario)===6&&!PILOT_EMAILS.includes(email))return "La cuenta piloto conserva sus dos correos autorizados.";
      if(email===clientEditRow.correo)return "El correo no ha cambiado.";
      if(records[2].rows.some(r=>Number(r.id_usuario)!==Number(clientEditRow.id_usuario)&&String(r.correo??"").trim().toLowerCase()===email))return "El correo ya existe en el listado consultado.";
      return "";
    }
    if((step===0||step===2)&&(!name||Array.from(name).length>120))return "El nombre debe tener de 1 a 120 caracteres.";
    if(clientEditRow){if(!canEditClient(clientEditRow))return "Edición no disponible. Actualiza los datos.";if(name===clientEditRow.nombre)return "El nombre no ha cambiado.";return "";}
    if(step>=1&&(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||Array.from(email).length>150))return "Escribe un correo válido de hasta 150 caracteres.";
    if(step>=1&&records[2]?.rows.some(r=>String(r.correo??"").trim().toLowerCase()===email))return "El correo ya existe en el listado consultado.";
    return "";
  }
  function renderClient(){
    for(const [index,field] of ["name","email","review"].entries())$("client-"+field+"-row").hidden=index!==clientStep;
    $("client-title").textContent=clientEditRow?(clientEditField==="correo"?"Editar correo":"Editar nombre"):"Nuevo cliente";
    $("client-step").textContent=clientEditRow?"Paso "+(clientStep===2?2:1)+" de 2":"Paso "+(clientStep+1)+" de 3";
    $("client-back").disabled=clientStep===(clientEditField==="correo"?1:0)||clientSaving;
    $("client-next").disabled=clientSaving;$("cancel-client").disabled=clientSaving;
    $("client-next").textContent=clientStep===2?(clientEditRow?"Confirmar cambio":"Registrar cliente"):"Siguiente";
    $("client-message").textContent="";
    $("client-review-note").textContent=clientEditRow?(clientEditField==="correo"?"Solo se guardará el correo. El nombre, el acceso y las asignaciones no se modificarán.":"Solo se guardará el nombre. El correo, el acceso y las asignaciones no se modificarán."):"Se registrará un cliente real. No se asignarán vehículos ni se enviarán credenciales desde esta página.";
    if(clientStep===2)$("client-review").textContent=clientEditRow?"Cliente #"+Number(clientEditRow.id_usuario)+" · "+(clientEditField==="correo"?clientEditRow.correo+" → "+clientEmail():String(clientEditRow.nombre)+" → "+clientName()):clientName()+" · "+clientEmail();
  }
  function openClient(){
    if(!token||view!=="2"||!records[2]||records[2].error||clientSaving)return;
    closeClient(true);closeRecord();clientOpen=true;renderClient();$("client-dialog").showModal();
  }
  function openClientEdit(){
    const row=selectedRecord?.row;
    if(selectedRecord?.section!==sections[2]||!canEditClient(row))return;
    closeClient(true);closeRecord();clientOpen=true;clientEditRow=row;clientEditField="nombre";$("client-name").value=String(row.nombre??"");renderClient();$("client-dialog").showModal();
  }
  function openClientEmailEdit(){
    const row=selectedRecord?.row;
    if(selectedRecord?.section!==sections[2]||!canEditClientEmail(row))return;
    closeClient(true);closeRecord();clientOpen=true;clientEditRow=row;clientEditField="correo";clientStep=1;$("client-email").value=row.correo;renderClient();$("client-dialog").showModal();
  }
  async function saveClientEmail(){
    if(!clientOpen||clientEditField!=="correo"||clientStep!==2||!canEditClientEmail(clientEditRow))return;
    const error=clientError(2);if(error){$("client-message").textContent=error;return;}
    const email=clientEmail(),oldName=clientEditRow.nombre,id=Number(clientEditRow.id_usuario),ctx=begin();
    clientSaving=true;$("client-next").disabled=true;$("client-back").disabled=true;$("cancel-client").disabled=true;
    $("client-message").textContent="Guardando…";
    let message="Cambio de correo no confirmado. Consulta el listado antes de reintentar.",problem=true,accepted=false;
    try{
      const response=await fetch(API+"/admin/clientes/"+id+"/correo",{method:"PUT",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({correo:email}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada. Consulta clientes antes de volver a intentar.",true);return;}
      if(!response.ok)message="Edición de correo no confirmada (HTTP "+response.status+"). Consulta el listado antes de reintentar.";
      else{const data=await response.json();if(ctx.id!==generation)return;accepted=Number(data?.id_cliente)===id&&[0,1].includes(data?.actualizados);}
    }catch(e){if(ctx.id!==generation)return;}
    if(ctx.id!==generation)return;
    closeClient(true);const refreshGeneration=generation+1;await load();
    if(token&&generation===refreshGeneration&&view==="2"){
      const matches=records[2]&&!records[2].error?records[2].rows.filter(r=>Number(r.id_usuario)===id):[];
      if(accepted&&matches.length===1&&isPilotClient(matches[0])&&matches[0].correo===email&&matches[0].nombre===oldName){message="Correo confirmado mediante nueva consulta. Acceso sin cambios.";problem=false;}
      status(message,problem);
    }
  }
  async function saveClientName(){
    if(!clientOpen||clientEditField!=="nombre"||clientStep!==2||!canEditClient(clientEditRow))return;
    const error=clientError(2);if(error){$("client-message").textContent=error;return;}
    const name=clientName(),id=Number(clientEditRow.id_usuario),ctx=begin();
    clientSaving=true;$("client-next").disabled=true;$("client-back").disabled=true;$("cancel-client").disabled=true;
    $("client-message").textContent="Guardando…";
    let message="Cambio no confirmado. Consulta el listado antes de reintentar.",problem=true,accepted=false;
    try{
      const response=await fetch(API+"/admin/clientes/"+id+"/nombre",{method:"PUT",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({nombre:name}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada. Consulta clientes antes de volver a intentar.",true);return;}
      if(!response.ok)message="Edición no confirmada (HTTP "+response.status+"). Consulta el listado antes de reintentar.";
      else{const data=await response.json();if(ctx.id!==generation)return;accepted=Number(data?.id_cliente)===id&&[0,1].includes(data?.actualizados);}
    }catch(e){if(ctx.id!==generation)return;}
    if(ctx.id!==generation)return;
    closeClient(true);const refreshGeneration=generation+1;await load();
    if(token&&generation===refreshGeneration&&view==="2"){
      const matches=records[2]&&!records[2].error?records[2].rows.filter(r=>Number(r.id_usuario)===id):[];
      if(accepted&&matches.length===1&&isPilotClient(matches[0])&&matches[0].nombre===name){message="Nombre confirmado mediante nueva consulta. Acceso sin cambios.";problem=false;}
      status(message,problem);
    }
  }
  async function saveClient(){
    if(!token||view!=="2"||!clientOpen||clientSaving||!records[2]||records[2].error)return;
    const error=clientError(2);if(error){$("client-message").textContent=error;return;}
    const body={nombre:clientName(),correo:clientEmail()},ctx=begin();
    clientSaving=true;$("client-next").disabled=true;$("client-back").disabled=true;$("cancel-client").disabled=true;
    $("client-message").textContent="Registrando…";
    let message="",problem=false;
    try{
      const response=await fetch(API+"/admin/clientes",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(body),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:ctx.signal});
      if(ctx.id!==generation)return;
      if([401,403].includes(response.status)){reset("Sesión no autorizada. Consulta clientes antes de volver a intentar.",true);return;}
      if(!response.ok){message=response.status===409?"Conflicto de registro (HTTP 409). Verifica si el correo ya está registrado.":"Registro no confirmado (HTTP "+response.status+"). Consulta el listado antes de reintentar.";problem=true;}
      else{
        const data=await response.json();
        if(ctx.id!==generation)return;
        if(validId(data?.id_cliente)){message="Cliente #"+Number(data.id_cliente)+" registrado según la API.";if(data.acceso==="pendiente_de_activacion")message+=" Acceso pendiente de activación.";else{message+=" Estado de acceso no confirmado.";problem=true;}}
        else{message="Respuesta de registro no reconocida. Consulta el listado antes de reintentar.";problem=true;}
      }
    }catch(e){if(ctx.id!==generation)return;message="Resultado de registro incierto. Consulta el listado; no se repetirá automáticamente.";problem=true;}
    if(ctx.id!==generation)return;
    closeClient(true);await load();
    if(token&&records.length&&view==="2"){if(records[2]?.error){message+=" No se pudo actualizar la lista.";problem=true;}status(message,problem);}
  }
  $("client-form").addEventListener("submit",event=>{
    event.preventDefault();if(!token||!clientOpen||clientSaving)return;
    const error=clientError(clientStep);if(error){$("client-message").textContent=error;return;}
    if(clientStep<2){clientStep=clientEditRow?2:clientStep+1;renderClient();return;}
    return clientEditRow?(clientEditField==="correo"?saveClientEmail():saveClientName()):saveClient();
  });
  $("client-back").addEventListener("click",()=>{if(clientOpen&&!clientSaving&&clientStep>0){clientStep=clientEditRow?(clientEditField==="correo"?1:0):clientStep-1;renderClient();}});
  $("cancel-client").addEventListener("click",()=>closeClient());
  $("client-dialog").addEventListener("cancel",event=>{event.preventDefault();closeClient();});
  $("new-client").addEventListener("click",openClient);
  $("edit-client").addEventListener("click",openClientEdit);
  $("edit-client-email").addEventListener("click",openClientEmailEdit);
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
    $("new-model").hidden=view!=="0"||!entry||Boolean(entry.error);
    $("new-client").hidden=view!=="2"||!entry||Boolean(entry.error);
    $("new-demo-draft").hidden=view!=="4";$("new-demo-draft").disabled=!canDraft();
    $("check-eligible").hidden=view!=="1";$("check-eligible").disabled=!baseCommercial();
    $("new-unit").hidden=view!=="1";$("new-unit").disabled=!UNIT_RELEASED||!baseCommercial()||!activeModels().length;
    $("new-assignment").hidden=view!=="3";$("new-assignment").disabled=!ASSIGNMENT_RELEASED||!freeUnits().length||!activeClients().length;
    if(!section||!entry){$("record-count").textContent="Consulta no disponible.";return;}
    if(entry.error){$("record-count").textContent="Consulta no disponible.";$("record-filter").disabled=true;$("clear-filter").disabled=true;paint(section,[],entry.error);return;}
    $("record-filter").disabled=false;$("clear-filter").disabled=false;
    const q=normalize($("record-filter").value.trim());
    const rows=q?entry.rows.filter(row=>detailColumns(section).some(([,field])=>normalize(cellValue(row,field)).includes(q))):entry.rows;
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
    closeDemoDraft(true);closeCommercial(true);closeRecord();view=next;page=0;$("view-select").value=next;$("record-filter").value="";$("tables").replaceChildren();$("record-count").textContent="";
    for(const button of menu){if(button.dataset.view===view)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");}
    const overview=view==="overview";$("overview").hidden=!overview;$("detail").hidden=overview;
    $("view-title").textContent=overview?"Dashboard":sections[Number(view)].title;
    $("new-model").hidden=true;$("new-client").hidden=true;$("new-unit").hidden=true;$("new-assignment").hidden=true;$("new-demo-draft").hidden=true;$("check-eligible").hidden=true;$("view-mode").textContent=view==="0"?"Catálogo":view==="2"?"Registro":"Solo consulta";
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
