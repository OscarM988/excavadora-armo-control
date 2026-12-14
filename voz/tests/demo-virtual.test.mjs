import test from 'node:test';import assert from 'node:assert/strict';
import {StoredDemo,validateSequence} from '../../gemelo-digital/demo-almacenada.mjs';
const catalog=Array.from({length:13},(_,i)=>({id_vehiculo:1,activo:1,id_comando:i+1,codigo:i+1}));
const rows=[[1,2000,400],[3,1000,300],[5,1500,300],[7,900,250],[8,900,250],[6,1500,300],[2,2000,400],[13,500,0]].map(([codigo,duracion_ms,pausa_ms],i)=>({orden:i+1,codigo,id_comando:codigo,duracion_ms,pausa_ms}));
function fixture(){let ok=true,clock=0,uid=0;const queue=new Map(),events=[];const demo=new StoredDemo({available:()=>ok,load:async()=>rows,catalog:()=>catalog,send:(type,code)=>{events.push([clock,type,code]);return true;},stop:()=>events.push([clock,'stop',13]),schedule:(f,ms)=>{queue.set(++uid,{f,t:clock+ms});return uid;},unschedule:id=>queue.delete(id)});return{demo,events,queue,disable:()=>{ok=false},advance(){const next=[...queue].sort((a,b)=>a[1].t-b[1].t)[0];if(!next)return false;queue.delete(next[0]);clock=next[1].t;next[1].f();return true;}};}
test('Ocho pasos reales, orden y 12500 ms de duración y pausas',async()=>{const f=fixture();await f.demo.start(1);while(f.advance());assert.deepEqual(f.events.filter(e=>e[1]==='demo-step').map(e=>[e[0],e[2].code]),[[0,1],[2400,3],[3700,5],[5500,7],[6650,8],[7800,6],[9600,2],[12000,13]]);assert.deepEqual(f.events.at(-1),[12500,'stop',13]);assert.equal(f.demo.busy,false);});
test('Rechaza códigos, duplicados, tipos, catálogo y duración fuera de límites',()=>{for(const bad of [{codigo:99},{orden:2},{duracion_ms:'2000'},{id_comando:9},{duracion_ms:2001}])assert.throws(()=>validateSequence([{...rows[0],...bad},...rows.slice(1)],catalog));});
test('STOP invalida temporizadores y no continúa',async()=>{const f=fixture();await f.demo.start(1);f.demo.cancel();assert.equal(f.advance(),false);assert.equal(f.events.at(-1)[1],'stop');});
test('Pérdida de disponibilidad cancela antes del siguiente paso',async()=>{const f=fixture();await f.demo.start(1);f.disable();while(f.advance());assert.equal(f.events.filter(e=>e[1]==='demo-step').length,1);assert.equal(f.demo.busy,false);});
test('Consulta tardía no reproduce órdenes después de cancelar',async()=>{const f=fixture();let done;f.demo.load=()=>new Promise(r=>done=r);const p=f.demo.start(1);f.demo.cancel();done(rows);await p;assert.equal(f.events.some(e=>e[1]==='demo-step'),false);});

// Simula la restricción de receptor de los temporizadores nativos de Window.
// No modifica la API ni abre conexiones reales.
test('Temporizadores predeterminados conservan el receptor global y recorren ocho pasos',async()=>{
 const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout;
 const queue=new Map(),events=[];let clock=0,uid=0;
 try{
  globalThis.setTimeout=function(fn,ms){assert.equal(this,globalThis,'Illegal invocation');queue.set(++uid,{fn,t:clock+ms});return uid;};
  globalThis.clearTimeout=function(id){assert.equal(this,globalThis,'Illegal invocation');queue.delete(id);};
  const demo=new StoredDemo({available:()=>true,load:async()=>rows,catalog:()=>catalog,send:(type,code)=>{events.push([clock,type,code]);return true;},stop:()=>events.push([clock,'stop',13])});
  assert.equal(await demo.start(1),true);
  while(queue.size){const [id,job]=[...queue].sort((a,b)=>a[1].t-b[1].t)[0];queue.delete(id);clock=job.t;job.fn();}
  assert.equal(events.filter(e=>e[1]==='demo-step').length,8);assert.deepEqual(events.at(-1),[12500,'stop',13]);assert.equal(demo.busy,false);
  assert.equal(await demo.start(1),true);demo.cancel();assert.equal(queue.size,0);assert.equal(demo.busy,false);
 }finally{globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;}
});
test('STOP libera la interfaz incluso si clearTimeout falla; callback tardío no ejecuta',async()=>{
 let late,stops=0,changes=0,commands=0;
 const demo=new StoredDemo({available:()=>true,load:async()=>rows,catalog:()=>catalog,send:()=>{commands++;return true;},stop:()=>{stops++;},changed:()=>{changes++;},schedule:fn=>{late=fn;return 1;},unschedule:()=>{throw Error('Illegal invocation');}});
 await demo.start(1);demo.cancel();assert.equal(demo.busy,false);assert.equal(stops,1);assert.equal(changes,2);late();assert.equal(commands,1);
});
test('Fallo al programar una pausa cancela y libera la interfaz',async()=>{
 let tick,stops=0,calls=0;
 const demo=new StoredDemo({available:()=>true,load:async()=>rows,catalog:()=>catalog,send:()=>true,stop:()=>{stops++;},schedule:fn=>{if(++calls===2)throw Error('Temporizador no disponible');tick=fn;return 1;},unschedule:()=>{}});
 await demo.start(1);tick();assert.equal(demo.busy,false);assert.equal(stops,1);
});
