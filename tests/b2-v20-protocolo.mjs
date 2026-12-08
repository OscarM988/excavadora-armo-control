import {crearControl} from '../src/v20-supervisado-core.mjs';
async function probar(crearControl){
 const passed=[];const check=(v,t)=>{if(!v)throw Error(t);passed.push(t)};
 const flush=async()=>{for(let i=0;i<24;i++)await Promise.resolve()};
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}};
 function lab(overrides={}){
  let allowed=true,now=1000;const calls=[],msgs=[],timers=new Map();let serial=0;
  const session={id:1,token:"LAB-FICTICIO"};
  const stopAck={acuse_esp8266:true,confirmacion_fisica:false,resultado:{salidas_ordenadas_apagadas:true,codigo:13}};
  const permit=d=>({ticket_inicio:"a".repeat(32),id_pulsacion:d.id_pulsacion,codigo_comando:d.codigo_comando,vigencia_ms:600,confirmacion_fisica:false});
  const ack=(d,seq)=>({identificador:"b".repeat(32),secuencia:seq,confirmacion_fisica:false,resultado:{acuse_esp8266:true,publicado:true,confirmacion_fisica:false,id_vehiculo:1,codigo:d.codigo_comando,identificador:"b".repeat(32),secuencia:seq,generacion:"c".repeat(32)}});
  const control=crearControl({pedir:async(s,route,d)=>{calls.push({route,d});if(overrides[route])return await overrides[route](d,{permit,ack,stopAck});if(route==="control-continuo/permiso-inicio")return permit(d);if(route==="control-continuo/iniciar")return ack(d,0);if(route==="control-continuo/renovar")return ack(d,d.secuencia);if(route==="ejecutar-comando")return stopAck;throw Error("Ruta inesperada");},sesionVigente:s=>allowed&&s.id===1&&s.token===session.token,nuevoId:()=>"d".repeat(32),avisar:m=>msgs.push(m),reloj:()=>now,programar:f=>{timers.set(++serial,f);return serial},cancelar:id=>timers.delete(id)});
  return {control,calls,msgs,session,timers,deny:()=>{allowed=false},advance:n=>{now+=n},tick:()=>{const [id,f]=timers.entries().next().value;timers.delete(id);f()}};
 }
 {
  const l=lab();check(!l.control.presionar({...l.session,id:4},1)&&l.calls.length===0,"Rechazo vehículo ajeno al piloto");
  l.deny();check(!l.control.presionar(l.session,1)&&l.calls.length===0,"Rechazo sesión no vigente");
 }
 {
  const l=lab();check(l.control.presionar(l.session,1),"Inicio lógico autorizado en simulador");await flush();
  check(l.calls.map(x=>x.route).join(",")==="control-continuo/permiso-inicio,control-continuo/iniciar","Permiso antes de inicio");
  check(!l.control.presionar(l.session,2),"Un gesto simultáneo");
  l.advance(200);l.tick();await flush();check(l.calls.at(-1).route==="control-continuo/renovar"&&l.calls.at(-1).d.secuencia===1,"Renovación secuenciada");
  l.control.soltar();await flush();check(l.calls.at(-1).route==="ejecutar-comando"&&l.control.estado()==="INACTIVO"&&l.timers.size===0,"Liberación detiene renovación");
 }
 {
  const pending=deferred();let p;const l=lab({"control-continuo/permiso-inicio":(d,{permit})=>{p=permit(d);return pending.promise}});
  l.control.presionar(l.session,1);l.control.soltar();await flush();pending.resolve(p);await flush();
  check(!l.calls.some(x=>x.route==="control-continuo/iniciar")&&l.calls.some(x=>x.route==="ejecutar-comando")&&l.control.estado()==="INACTIVO","Soltar mientras permiso pendiente");
 }
 {
  const pending=deferred();let p;const l=lab({"control-continuo/iniciar":(d,{ack})=>{p=ack(d,0);return pending.promise}});
  l.control.presionar(l.session,1);await flush();l.control.soltar();await flush();check(l.calls.at(-1).route==="ejecutar-comando","STOP inmediato con inicio en vuelo");
  pending.resolve(p);await flush();check(l.calls.filter(x=>x.route==="ejecutar-comando").length>=2&&l.control.estado()==="INACTIVO","STOP reafirmado tras respuesta tardía");
 }
 {
  const l=lab({"ejecutar-comando":()=>({acuse_esp8266:false})});l.control.presionar(l.session,1);await flush();l.control.soltar();await flush();
  check(l.control.estado()==="FALLO"&&!l.control.presionar(l.session,2),"STOP no confirmado bloquea nuevo gesto");
 }
 {
  const l=lab();l.control.presionar(l.session,1);await flush();l.deny();l.control.revisar();await flush();
  check(l.calls.at(-1).route==="ejecutar-comando"&&l.timers.size===0,"Revocación simulada cancela control");
 }
 {
  const l=lab();l.control.presionar(l.session,1);await flush();l.advance(451);l.tick();await flush();check(!l.calls.some(x=>x.route==="control-continuo/renovar")&&l.calls.at(-1).route==="ejecutar-comando","Renovación tardía se rechaza");
 }
 {
  const l=lab({"control-continuo/iniciar":(d,{ack})=>({...ack(d,0),confirmacion_fisica:true})});l.control.presionar(l.session,1);await flush();check(l.calls.at(-1).route==="ejecutar-comando"&&l.control.estado()==="INACTIVO","ACK incompatible provoca parada");
 }
 return passed;
}
const result=await probar(crearControl);
for(const label of result) console.log('PASS '+label);
console.log(result.length+'/'+result.length+' PASS — simulador, sin red');
