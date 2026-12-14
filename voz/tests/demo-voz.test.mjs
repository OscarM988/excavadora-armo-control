import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDemoProposal,resolveDemo,mayHandoff} from '../src/demo-intent.mjs';
const p=(id=1,t='Ejecutar Demo principal')=>({tipo:'demo_almacenada',valido:true,transcripcion:t,accion:'ejecutar',id_demo:id});
const rows=[{id_demo:1,nombre:'Demo principal',activo:1,id_vehiculo:1},{id_demo:3,nombre:'DEMO PRUEBA MOVIMIENTOS',activo:1,id_vehiculo:1},{id_demo:4,nombre:'EXCAVACION_ARMO',activo:1,id_vehiculo:1}];
test('tres DEMOS y puntuación de Whisper',()=>{for(const [id,s] of [[1,'Ejecutar Demo principal.'],[3,'Ejecutar demo de prueba de movimientos'],[4,'Ejecutar excavación ARMO']])assert.equal(validateDemoProposal(p(id,s)).id_demo,id);});
test('negación, pregunta, ambigüedad y múltiples órdenes',()=>{for(const s of ['No ejecutar Demo principal','¿Ejecutar Demo principal?','Ejecutar demo','Ejecutar Demo principal y retroceder'])assert.throws(()=>validateDemoProposal(p(1,s)));});
test('identificador erróneo, código 8 y tipo incorrecto',()=>{for(const id of [3,8,'1',null])assert.throws(()=>validateDemoProposal(p(id)));assert.throws(()=>validateDemoProposal({...p(),tipo:'movement'}));});
test('contrato estricto y rechazo sin acción',()=>{assert.throws(()=>validateDemoProposal({...p(),codigo:8}));assert.throws(()=>validateDemoProposal({...p(),valido:false}));assert.equal(validateDemoProposal({...p(),valido:false,accion:null,id_demo:null}).valido,false);});
test('cancelar no es iniciar',()=>{assert.equal(validateDemoProposal({...p(),transcripcion:'Cancelar demo',accion:'cancelar',id_demo:null}).accion,'cancelar');assert.throws(()=>validateDemoProposal({...p(),accion:'cancelar'}));});
test('catálogo vigente y tres nombres',()=>{for(const d of rows)assert.equal(resolveDemo(d.id_demo,rows).nombre,d.nombre);});
test('catálogo duplicado, ausente, inactivo, renombrado o ajeno',()=>{for(const r of [[],[rows[0],rows[0]],[{...rows[0],activo:0}],[{...rows[0],nombre:'Otra'}],[{...rows[0],id_vehiculo:2}]])assert.throws(()=>resolveDemo(1,r));});
const h={until:100,now:50,session:'fixture',currentSession:'fixture',available:true,destination:'demo-virtual'};
test('transferencia vigente, sesión y destino',()=>{assert.equal(mayHandoff(h),true);assert.equal(mayHandoff({...h,destination:'demo-bank'}),true);});
test('transferencia expirada o control no disponible',()=>{for(const x of [{now:100},{currentSession:'otro'},{available:false},{destination:'movement'},{session:''}])assert.equal(mayHandoff({...h,...x}),false);});

import {interpret} from '../src/ai-client.js';
import {ArmoVoicePanel} from '../control-panel.js';
test('FormData anterior sin intent y nuevo intent demo; sin red real',async()=>{
 const old=globalThis.fetch,seen=[];
 try{
  globalThis.fetch=async(url,opt)=>{seen.push([url,opt.method,opt.body.get('intent'),opt.body.get('provider')]);return new Response(JSON.stringify(opt.body.get('intent')==='demo'?p():{valido:true,transcripcion:'Avanzar',codigo:1,duracion_ms:1000}),{status:200});};
  const b=new Blob(['fixture'],{type:'audio/webm'});
  assert.equal((await interpret(b,'groq','fixture')).codigo,1);
  assert.equal((await interpret(b,'gemini','fixture',undefined,'demo')).id_demo,1);
  assert.deepEqual(seen.map(x=>x.slice(1)),[['POST',null,'groq'],['POST','demo','gemini']]);assert.ok(seen.every(x=>x[0].endsWith('/voice/interpret')));
  await assert.rejects(interpret(b,'groq','fixture',undefined,'unknown'),/Intent/);assert.equal(seen.length,2);
 }finally{globalThis.fetch=old;}
});
function mockPanel(destination='demo-virtual'){
 const events=[];
 const panel={proposal:{p:p(),destination,until:performance.now()+10000},generation:1,activo:true,closing:false,bank:null,moving:false,upload:null,state:'idle',invalidate(){this.proposal=null;},eligible:()=>true,paint:()=>{},catalog:()=>Array.from({length:13},(_,i)=>({id_vehiculo:1,id_comando:i+1,codigo:i+1,activo:1,nombre:i===12?'DETENER':'CMD'})),demoReady:()=>true,el:()=>({value:destination}),token:()=> 'fixture',loadDemos:async()=>rows,log:m=>events.push(m),text:()=>{},async close(){this.activo=false;events.push('closed');},handoffDemo(x){assert.equal(this.activo,false);events.push(x.destination);}};
 return {panel,events};
}
test('confirmar transfiere únicamente después de cerrar voz, ambos destinos',async()=>{
 const old=globalThis.document;globalThis.document={hidden:false,hasFocus:()=>true};
 try{for(const destination of ['demo-virtual','demo-bank']){const {panel,events}=mockPanel(destination);await ArmoVoicePanel.prototype.confirm.call(panel);assert.deepEqual(events.slice(-2),['closed',destination]);assert.equal(panel.proposal,null);}}
 finally{globalThis.document=old;}
});
test('cancelación mientras consulta catálogo invalida transferencia',async()=>{
 const old=globalThis.document;globalThis.document={hidden:false,hasFocus:()=>true};
 try{const {panel,events}=mockPanel();let release;panel.loadDemos=()=>new Promise(r=>release=r);const task=ArmoVoicePanel.prototype.confirm.call(panel);panel.generation++;panel.moving=false;release(rows);await task;assert.deepEqual(events,[]);}
 finally{globalThis.document=old;}
});
