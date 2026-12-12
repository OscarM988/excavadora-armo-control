import test from 'node:test';
import assert from 'node:assert/strict';
import {CommandController} from '../src/command-controller.js';
import {CONFIG} from '../src/config.js';
import {validateCatalog} from '../src/api-client.js';
import {CoordinadorControl} from '../../js/control-service.js';

const names=['AVANZAR','RETROCEDER','GIRAR_IZQUIERDA','GIRAR_DERECHA','MUSICA','CAMBIAR_VELOCIDAD','LUZ_LED','DEMO','EXCAVAR','DESCARGAR_PALA','GIRAR_VEHICULO_IZQUIERDA','GIRAR_VEHICULO_DERECHA','DETENER'];
const rows=names.map((nombre,i)=>({id_vehiculo:1,id_comando:101+i,codigo:i+1,activo:1,nombre}));
const origin='VOZ_CONTROL_BANCO';
function fixture(){
 const writes=[],views=[],logs=[];let c;const coord=new CoordinadorControl({obtenerToken:()=> 'fixture'});
 coord.cargarCatalogo(rows);coord.habilitar();assert.equal(coord.iniciarBancoVoz(),true);
 const event=(m)=>c.event({tipo:'movimiento_individual',id_vehiculo:1,movimiento:m,fecha_hora:new Date().toISOString()});
 c=new CommandController({view:n=>views.push(n),log:(...a)=>logs.push(a),paint:()=>{},token:()=> 'fixture',catalog:()=>validateCatalog(rows),online:()=>true,send:(id,t)=>coord.enviarBancoVoz(id,t),benchAllowed:true,origin});
 const movement=(body)=>({id_vehiculo:1,id_comando:body.id_comando,codigo:body.id_comando-100,origen:body.origen,persistido:true});
 const response=m=>new Response(JSON.stringify(m),{status:200});
 const stub=(handle)=>{globalThis.fetch=async(url,opt)=>{assert.equal(url,CONFIG.api+'/estado/movimiento');assert.equal(opt.method,'POST');const b=JSON.parse(opt.body);assert.equal(b.origen,origin);writes.push(b);return handle(movement(b));};};
 const automatic=()=>stub(m=>{event(m);return response(m);});
 return {coord,c,writes,views,logs,event,response,stub,automatic};
}
const p=(codigo,duracion_ms=1000)=>({valido:true,transcripcion:'orden',codigo,duracion_ms});
async function ready(f){f.automatic();assert.equal(f.c.arm('bench'),true);await f.c.stop();assert.equal(f.c.benchReady,true);assert.equal(f.c.arm('bench'),true);}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('Banco integrado comparte coordinador; laboratorio independiente cerrado',async()=>{
 const old=globalThis.fetch;const f=fixture();try{
  assert.equal(CONFIG.benchEnabled,false);assert.equal(f.coord.habilitado,false);
  assert.equal(f.coord.mover('direccion','arriba'),false);assert.equal(await f.coord.extra('MUSICA'),false);assert.throws(()=>f.coord.habilitar(),/exclusivo/);
  await assert.rejects(f.coord.enviarBancoVoz(108,'fixture'),/fuera del banco/);
  await assert.rejects(f.coord.enviarBancoVoz(101,'incorrecto'),/no autorizado/);
  f.automatic();assert.equal(f.c.arm('bench'),true);f.c.offer(p(1));await f.c.confirm();assert.equal(f.writes.length,0);
  await f.c.stop();assert.equal(f.c.benchReady,true);assert.equal(f.c.armed,false);assert.equal(f.c.arm('bench'),true);
  f.c.offer(p(1));await f.c.confirm();assert.equal(f.views.at(-1),1);await f.c.stop();
  assert.deepEqual(f.writes.map(x=>x.id_comando),[113,101,113]);assert.equal(f.views.at(-1),13);
  f.coord.finalizarBancoVoz();await assert.rejects(f.coord.enviarBancoVoz(101,'fixture'),/no autorizado/);assert.equal(f.coord.habilitado,false);
 }finally{globalThis.fetch=old;}
});
test('Espera HTTP y WSS propio; otro origen y código se ignoran',async()=>{
 const old=globalThis.fetch;const f=fixture();try{
  await ready(f);let m;f.stub(x=>{m=x;return f.response(x);});f.c.offer(p(2));const pending=f.c.confirm();await tick();
  assert.ok(m);assert.equal(f.views.includes(2),false);f.event({...m,origen:'CONTROL_WEB'});f.event({...m,codigo:1});await tick();assert.equal(f.views.includes(2),false);
  f.event(m);await pending;assert.equal(f.views.at(-1),2);f.automatic();await f.c.stop();
 }finally{globalThis.fetch=old;}
});
test('STOP único compartido; movimiento HTTP tardío bloquea rearme y no reproduce',async()=>{
 const old=globalThis.fetch;const f=fixture();try{
  await ready(f);let release;f.stub(m=>m.codigo===13?(f.event(m),f.response(m)):new Promise(resolve=>{release=()=>resolve(f.response(m));}));
  f.c.offer(p(1));const movement=f.c.confirm();await tick();assert.equal(typeof release,'function');const first=f.c.stop('STOP directo'),second=f.c.stop('Otro STOP');assert.equal(first,second);await first;assert.equal(f.c.stopUncertain,true);assert.equal(f.c.arm('bench'),false);
  release();await movement;await tick();assert.equal(f.views.includes(1),false);assert.equal(f.writes.filter(x=>x.id_comando===113).length,2);assert.equal(f.coord.enviando,false);
 }finally{globalThis.fetch=old;}
});
test('DEMO y escrituras fuera del banco se bloquean sin consultar red',async()=>{
 const old=globalThis.fetch;const f=fixture();try{f.automatic();await assert.rejects(f.coord.enviarBancoVoz(108,'fixture'));f.coord.finalizarBancoVoz();await assert.rejects(f.coord.enviarBancoVoz(113,'fixture'));assert.equal(f.writes.length,0);}finally{globalThis.fetch=old;}
});
