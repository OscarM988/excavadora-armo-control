import test from 'node:test';
import assert from 'node:assert/strict';
import {ArmoVoicePanel} from '../control-panel.js';
const names=['AVANZAR','RETROCEDER','GIRAR_IZQUIERDA','GIRAR_DERECHA','MUSICA','CAMBIAR_VELOCIDAD','LUZ_LED','DEMO','EXCAVAR','DESCARGAR_PALA','GIRAR_VEHICULO_IZQUIERDA','GIRAR_VEHICULO_DERECHA','DETENER'];
const catalog=()=>names.map((nombre,i)=>({id_vehiculo:1,id_comando:i+1,codigo:i+1,activo:1,nombre}));
function fixture(){
 let focus=true,hidden=false,eligible=true,mode='bench';const calls=[];
 Object.defineProperty(globalThis,'document',{configurable:true,value:{get hidden(){return hidden;},hasFocus:()=>focus}});
 const panel=Object.create(ArmoVoicePanel.prototype);
 Object.assign(panel,{activo:false,closing:false,consent:{open:false,showModal(){this.open=true;},close(){this.open=false;}},consentCheck:{checked:false},consentAccept:{disabled:true},catalog,eligible:()=>eligible,mode:()=>mode,log:()=>{},startBank:()=>{calls.push('start');return false;},cancelBank:r=>calls.push('cancel:'+r),paint:()=>{}});
 return {panel,calls,setFocus:v=>focus=v,setHidden:v=>hidden=v,setEligible:v=>eligible=v,setMode:v=>mode=v};
}
test('Abrir banco solo presenta consentimiento; no reserva ni inicia transporte',()=>{const {panel,calls}=fixture();panel.open();assert.equal(panel.consent.open,true);assert.equal(panel.consentAccept.disabled,true);assert.deepEqual(calls,[]);panel.acceptConsent();assert.deepEqual(calls,[]);});
test('Consentimiento explícito permite intentar iniciar banco una vez',()=>{const {panel,calls}=fixture();panel.open();panel.consentCheck.checked=true;panel.acceptConsent();assert.equal(panel.consent.open,false);assert.equal(panel.consentCheck.checked,false);assert.equal(calls.filter(x=>x==='start').length,1);panel.acceptConsent();assert.equal(calls.filter(x=>x==='start').length,1);});
test('Pérdida de foco antes de aceptar cancela consentimiento y desarma',()=>{const {panel,calls,setFocus}=fixture();panel.open();panel.consentCheck.checked=true;setFocus(false);panel.acceptConsent();assert.equal(panel.consent.open,false);assert.equal(calls.length,1);assert.match(calls[0],/^cancel:/);});
test('Cambiar a virtual antes de aceptar no inicia banco',()=>{const {panel,calls,setMode}=fixture();panel.open();panel.consentCheck.checked=true;setMode('virtual');panel.acceptConsent();assert.equal(panel.consent.open,false);assert.equal(calls.length,1);assert.match(calls[0],/^cancel:/);});
test('Interrupción cancela consentimiento pendiente; voz activa conserva cierre de seguridad',()=>{const {panel,calls}=fixture();panel.open();panel.interrupt('Pérdida de foco');assert.equal(panel.consent.open,false);assert.deepEqual(calls,['cancel:Pérdida de foco']);panel.activo=true;panel.close=r=>{calls.push('close:'+r);};panel.interrupt('Pérdida de foco');assert.equal(calls.at(-1),'close:Pérdida de foco');});
