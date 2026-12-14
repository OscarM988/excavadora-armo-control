import test from 'node:test';import assert from 'node:assert/strict';import {DemoCancelGate} from '../src/demo-cancel.mjs';
const good={tipo:'demo_almacenada',valido:true,transcripcion:'Cancelar demo',accion:'cancelar',id_demo:null};
function fixture(kind='virtual'){let active={kind,run:kind==='virtual'?1:{},session:'test'},now=0;const calls=[];const gate=new DemoCancelGate({target:()=>active,now:()=>now,cancel:t=>calls.push(t)});return {gate,calls,change:t=>active=t,clock:t=>now=t,current:()=>active};}
test('virtual: propuesta no ejecuta; confirmación cancela una sola vez',()=>{const {gate,calls}=fixture();assert.ok(gate.offer(gate.begin(),good));assert.equal(calls.length,0);assert.ok(gate.confirm());assert.equal(calls.length,1);assert.equal(gate.confirm(),false);});
test('banco: conserva identidad de la ejecución',()=>{const {gate,calls,current}=fixture('bank');assert.ok(gate.offer(gate.begin(),good));assert.ok(gate.confirm());assert.equal(calls[0].run,current().run);});
test('sin DEMO propia no se captura',()=>{const {gate,change}=fixture();change(null);assert.equal(gate.begin(),null);});
test('observación externa no autoriza cancelación',()=>{const {gate,change,current}=fixture();change({...current(),kind:'observer'});assert.equal(gate.begin(),null);});
test('ejecutar DEMO no se convierte en cancelar',()=>{const {gate,calls}=fixture();assert.equal(gate.offer(gate.begin(),{...good,transcripcion:'Ejecutar demo principal',accion:'ejecutar',id_demo:1}),false);assert.equal(gate.confirm(),false);assert.equal(calls.length,0);});
test('negación se rechaza',()=>{const {gate}=fixture();assert.throws(()=>gate.offer(gate.begin(),{...good,transcripcion:'No cancelar demo'}));assert.equal(gate.confirm(),false);});
test('respuesta tardía tras finalizar no cancela',()=>{const {gate,change,calls}=fixture();const ticket=gate.begin();change(null);assert.equal(gate.offer(ticket,good),false);assert.equal(gate.confirm(),false);assert.equal(calls.length,0);});
test('nueva ejecución del mismo modo invalida propuesta previa',()=>{const {gate,change,current,calls}=fixture('bank');gate.offer(gate.begin(),good);change({...current(),run:{}});assert.equal(gate.confirm(),false);assert.equal(calls.length,0);});
test('cambio de sesión invalida propuesta',()=>{const {gate,change,current}=fixture();gate.offer(gate.begin(),good);change({...current(),session:'other'});assert.equal(gate.confirm(),false);});
test('caducidad de 10 s',()=>{const {gate,clock}=fixture();gate.offer(gate.begin(),good);clock(10000);assert.equal(gate.confirm(),false);});
test('descartar invalida respuestas en vuelo',()=>{const {gate}=fixture();const ticket=gate.begin();gate.clear();assert.equal(gate.offer(ticket,good),false);});
test('nueva grabación invalida una grabación previa',()=>{const {gate}=fixture();const old=gate.begin(),fresh=gate.begin();assert.equal(gate.offer(old,good),false);assert.ok(gate.offer(fresh,good));});
