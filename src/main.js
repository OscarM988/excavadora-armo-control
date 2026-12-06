import * as api from './api.js';
import {demoStopVerified} from './config.js';
import {catalog,activeRows,directions} from './catalog.js';
import {Control} from './control.js';
import {joystick} from './joystick.js';
import {connect} from './socket.js';

const el=id=>document.getElementById(id);
const report=text=>{el('feedback').textContent=text;};
const labels={MUSICA:'Música',CAMBIAR_VELOCIDAD:'Cambiar velocidad',LUZ_LED:'Luces LED',EXCAVAR:'Excavar',DESCARGAR_PALA:'Descargar pala',GIRAR_VEHICULO_IZQUIERDA:'Orugas · izquierda',GIRAR_VEHICULO_DERECHA:'Orugas · derecha'};
let commands=new Map(), demos=[], online=false, aws=false, state='sin verificar', demoBusy=false;
let sessionWasActive=false;
let cancelRequested=false;
let revision=0, checking=false, loginBusy=false;
const idle=()=>['sin_ejecucion','finalizado','cancelado'].includes(state);
const ready=()=>api.logged() && online && aws && idle() && !demoBusy && commands.size>1 && commands.has('DETENER');
const control=new Control(api.move,ready,report,render);
const allowed=name=>ready() && !control.stopping && !control.uncertain && (!name || commands.has(name));
function render() {
  const logged=api.logged(), busy=Boolean(control.pending || control.stopping);
  if (logged !== sessionWasActive) {
    sessionWasActive = logged;
    const message = logged ? 'Sesión de operador activa.' : 'Inicia sesión para controlar.';
    if (logged || el('feedback').textContent === 'Sesión de operador activa.') report(message);
    if (!logged && el('authState').textContent === 'Sesión iniciada') {
      el('authState').textContent = 'La sesión terminó. Vuelve a entrar.';
    }
  }
  for(const id of ['pad','arm']) el(id).setAttribute('aria-disabled',String(!allowed()));
  for(const button of document.querySelectorAll('[data-extra]')) button.disabled=button.dataset.extra==='DEMO' ? !commands.has('DEMO') : !allowed(button.dataset.extra) || busy || Boolean(owner);
  for(const b of el('extras').children) b.disabled=!allowed() || busy;
  el('stop').disabled=!logged || !commands.has('DETENER');
  el('start').disabled=!demoStopVerified || !allowed() || busy || !demos.length;
  el('cancel').disabled=!demoStopVerified || !logged || !['ejecutando','cancelando'].includes(state) || demoBusy;
  el('login').hidden=logged;el('leave').hidden=!logged;el('leave').disabled=busy || demoBusy || !idle();
  el('enter').disabled=loginBusy;
  el('demoState').textContent='Estado del servidor · '+state;
  el('demoGuard').hidden=demoStopVerified;
}
function halt() {
  if(api.logged() && commands.has('DETENER')) return control.stop(commands.get('DETENER'));
}
let owner=null;
const bindings={
  pad:['AVANZAR','RETROCEDER','GIRAR_IZQUIERDA','GIRAR_DERECHA'],
  arm:['DESCARGAR_PALA','EXCAVAR','GIRAR_VEHICULO_IZQUIERDA','GIRAR_VEHICULO_DERECHA']
};
const releases=Object.entries(bindings).map(([id, names])=>{
  const keys=Object.fromEntries(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].map((key,i)=>[key,names[i]]));
  return joystick(el(id),keys,allowed,name=>control.command(commands.get(name),true),halt,
    ()=>{if(owner && owner!==id)return false;owner=id;return true;},
    ()=>{owner=null;});
});
function release(){for(const finish of releases) finish();}
for(const button of document.querySelectorAll('[data-extra]')){
  button.onclick=()=>{
    const name=button.dataset.extra;
    if(name==='DEMO') document.querySelector('nav [aria-controls="secuencias"]').click();
    else if(!owner && allowed(name)) void control.command(commands.get(name));
  };
}
el('stop').onclick=()=>{release();void halt();if(demoStopVerified){if(demoBusy) cancelRequested=true;else if(state==='ejecutando') void demoAction(false);}};
function setState(value){revision++;state=value;render();}
async function reconcile() {
  const before=revision;
  try {const value=await api.execution();if(before===revision)setState(value);}
  catch{if(before===revision)setState('sin verificar');}
}
function showCatalog() {
  el('extras').replaceChildren();
  for(const [name,cmd] of commands) {
    if(directions.includes(name) || name==='DETENER' || name==='DEMO') continue;
    if(!Object.hasOwn(labels,name)) continue;
    const b=document.createElement('button');b.textContent=labels[name];
    b.onclick=()=>control.command(cmd);
    el('extras').append(b);
  }
}
function indicator(id,value,ok) {
  const node=el(id);node.textContent=(ok===true?'● ':ok===false?'× ':'◌ ')+value;
  node.dataset.ok=String(ok);
}
async function refresh() {
  if(checking) return;
  checking=true;
  try{
    indicator('aws','Comprobando');
    try{aws=await api.health();}catch{aws=false;}
    indicator('aws',aws?'Disponible':'No disponible',aws);
    if(!aws){release();setState('sin verificar');return;}
    // Mantener DETENER disponible aunque falle una consulta posterior del catálogo.
    const [cs,ds]=await Promise.allSettled([api.commands().then(catalog),api.demos().then(r=>activeRows(r,'id_demo'))]);
    if(cs.status==='fulfilled'){commands=cs.value;showCatalog();}
    else {
      if(cs.reason.message.startsWith('Cambió DETENER')) commands=new Map();
      release();
      const stop=commands.get('DETENER');
      commands=stop?new Map([['DETENER',stop]]):new Map();
      showCatalog();report('Catálogo sin verificar. '+cs.reason.message);
    }
    const selected=el('demo').value;
    demos=ds.status==='fulfilled'?ds.value:[];
    el('demo').replaceChildren(...demos.map(d=>new Option(d.nombre,String(d.id_demo))));
    if(demos.some(d=>String(d.id_demo)===selected)) el('demo').value=selected;
    if(ds.status==='rejected') report('No se pudo cargar la lista DEMO.');
    await reconcile();
  } finally {checking=false;render();}
}
async function demoAction(start) {
  if(!demoStopVerified || demoBusy) return;
  const id=Number(el('demo').value);
  if(start && (!allowed() || control.pending || !demos.some(d=>d.id_demo===id))) return;
  if(!start && !api.logged()) return;
  demoBusy=true;render();
  try{if(start) await api.start(id);else await api.cancel();}
  catch(error){report(error.message);}
  finally{
    await reconcile();demoBusy=false;render();
    if(cancelRequested){
      cancelRequested=false;
      if(start && !idle()) await demoAction(false);
    }
  }
}
el('start').onclick=()=>demoAction(true);el('cancel').onclick=()=>demoAction(false);
el('login').onsubmit=async e=>{
  e.preventDefault();if(loginBusy)return;loginBusy=true;render();
  try{await api.login(el('user').value,el('pass').value);el('authState').textContent='Sesión iniciada';await reconcile();}
  catch(error){el('authState').textContent=error.message;}
  finally{el('pass').value='';loginBusy=false;render();}
};
el('leave').onclick=()=>{release();api.logout();el('authState').textContent='Sesión cerrada';render();};
connect(value=>{
  monitorConnection(value);
  online=value==='En línea';indicator('ws',value,online?true:value==='Desconectado'?false:undefined);
  if(!online){release();setState('sin verificar');}else void reconcile();
  render();
},event=>{
  receiveMonitorEvent(event);
  if(event.tipo==='movimiento_individual' && typeof event.movimiento?.comando==='string') {
    report('Evento de la API · '+event.movimiento.comando);
  }
  if(event.tipo==='demo_movimiento' && Number.isSafeInteger(event.orden)) {
    setState('ejecutando');report('DEMO '+event.id_demo+' · paso '+event.orden);
  }
  const states={demo_iniciado:'ejecutando',demo_cancelado:'cancelado',demo_finalizado:'finalizado',demo_error:'error'};
  if(Object.hasOwn(states,event.tipo)){setState(states[event.tipo]);if(!idle()) release();}
});
render();void refresh();setInterval(refresh,25000);setInterval(render,1000);

import { receiveMonitorEvent, monitorConnection } from './monitoreo.js';
