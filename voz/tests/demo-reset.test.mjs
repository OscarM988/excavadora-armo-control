import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation} from '../../gemelo-digital/src/simulation.js';
import {resetVirtual} from '../../gemelo-digital/src/reset-virtual.mjs';
const cfg=JSON.parse(fs.readFileSync(new URL('../../gemelo-digital/assets/armo.geometry.json',import.meta.url)));
const meshes=JSON.parse(fs.readFileSync(new URL('../../gemelo-digital/assets/demo-clearance.json',import.meta.url)));
function fixture(){const sim=new Simulation(cfg,meshes);let now=0;const calls=[];const options={real:false,storedStep:false,sim,demo:{running:false},stop:(why,notify)=>{calls.push(['stop',notify]);sim.stop(why);},clearAudio:()=>calls.push('audio'),clearLights:()=>calls.push('lights'),redraw:()=>calls.push('redraw')};function run(c,d){assert.equal(sim.start(c,'stored-demo',now,d),true);for(let t=0;t<d;t+=20){now+=20;sim.step(now,.02);if(!sim.active)break;}const reason=sim.reason;sim.stop();now+=300;return reason;}function sequence(){const reasons=[run(1,2000),run(3,1000)];sim.setFast(! (sim.speedFactor===1.5));reasons.push(run(2,2000));return reasons;}return {sim,options,calls,run,sequence};}
const done='Duración agotada / reloj inválido';
test('reproduce límite acumulado con geometría real de simulación',()=>{const f=fixture();assert.deepEqual(f.sequence(),[done,done,done]);assert.ok(f.sim.q.turret>1);assert.equal(f.run(1,2000),done);assert.equal(f.run(3,1000),'Límite virtual alcanzado');assert.ok(Math.abs(f.sim.q.turret*180/Math.PI-155)<1e-8);});
test('tres secuencias desde inicio tras reinicio explícito',()=>{const f=fixture();for(let i=0;i<3;i++){assert.deepEqual(f.sequence(),[done,done,done]);assert.equal(resetVirtual(f.options),true);assert.equal(f.sim.speedFactor,1);assert.deepEqual(f.sim.pose,{x:0,z:0,yaw:0});assert.equal(f.sim.q.turret,0);assert.deepEqual(f.sim.dist,[0,0]);assert.equal(f.sim.last,13);}});
test('reinicio restablece brazos, audio, luz y cámara sin aviso de interrupción',()=>{const f=fixture();f.sim.q.boom=.05;f.sim.q.stick=.3;f.sim.phase=.5;assert.equal(resetVirtual(f.options),true);assert.equal(f.sim.q.boom,0);assert.equal(f.sim.q.stick,0);assert.equal(f.sim.phase,0);assert.deepEqual(f.calls,['audio',['stop',false],'lights','redraw']);});
test('prohibido en modo real',()=>{const f=fixture();f.options.real=true;assert.equal(resetVirtual(f.options),false);assert.deepEqual(f.calls,[]);});
test('prohibido durante DEMO almacenada o interna',()=>{const f=fixture();f.options.storedStep=true;assert.equal(resetVirtual(f.options),false);f.options.storedStep=false;f.options.demo.running=true;assert.equal(resetVirtual(f.options),false);assert.deepEqual(f.calls,[]);});
test('prohibido durante movimiento manual',()=>{const f=fixture();f.sim.start(1,'panel',0,1000);assert.equal(resetVirtual(f.options),false);assert.equal(f.sim.active.code,1);assert.deepEqual(f.calls,[]);});
