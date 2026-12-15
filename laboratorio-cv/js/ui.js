import {makeSensorBridge} from '../../js/sensor-bridge-53.js';
const sensorBridge=makeSensorBridge('cv');
import {CONFIG,COMMANDS} from './config.js';import {geometry,calibrate,interpret,Stability} from './gesture-engine.js';import {LocalController} from './command-controller.js';import {openCamera,closeCamera} from './camera.js';import {createTracker} from './hand-tracker.js';import {ApiClient} from './api-client.js';import {Observer} from './ws-client.js';
const $=id=>document.getElementById(id);const say=(id,s)=>$(id).textContent=s;const log=s=>{const line=document.createElement('div');line.textContent=new Date().toLocaleTimeString()+' · '+s;$('log').prepend(line);while($('log').childNodes.length>60)$('log').lastChild.remove();};const indicator=(id,s,ok=false)=>{say(id,s);$(id).className=ok?'ok':'bad';};let lastCode=13,lastFrame=-Infinity,lastVideo=-1,epoch=0,tracker=null,raf=0,neutral=null,hands={},starting=false,healthOK=false,rdOK=false;const api=new ApiClient(),stable=new Stability();const local=new LocalController((code,reason)=>{sensorBridge.report(code);say('command',code+' · '+COMMANDS[code]);if(code!==13)lastCode=code;log(reason+' · '+COMMANDS[code]);$('arm').textContent=local.armed?'Deshabilitar simulación':'Habilitar simulación';});const ws=new Observer((s,ok)=>{indicator('ws',s,ok);if(!ok&&local.armed&&api.token)halt('WSS no disponible');buttons();},d=>{say('event',String(d.estado?.comando??'Estado recibido')+' · '+new Date().toLocaleTimeString());});
// Preparación local: nunca se envían movimientos físicos.
const prepStatus=document.createElement('p');
prepStatus.id='prepStatus';
prepStatus.className='alert alert-info py-2 mt-2 mb-1';
prepStatus.setAttribute('role','status');
prepStatus.textContent='Calibración pendiente. Pulsa Calibrar y coloca ambas palmas frente a la cámara.';
$('cal').parentElement.after(prepStatus);
let preparation=null;
function cancelPreparation(reason){
    if(!preparation)return;
    clearInterval(preparation.timer);
    preparation=null;
    $('cal').disabled=false;
    $('arm').disabled=false;
    prepStatus.textContent='Preparación cancelada: '+reason;
}
function prepare(kind){
    if(!tracker||starting||!$('video').srcObject){prepStatus.textContent='Inicia la cámara primero.';return;}
    if(kind==='arm'&&!neutral){prepStatus.textContent='Primero calibra ambas palmas.';return;}
    halt(kind==='cal'?'Recalibración':'Preparar simulación');
    if(kind==='cal')neutral=null;
    const started=performance.now(),job={timer:null,kind,readySince:null};
    preparation=job;
    $('cal').disabled=true;$('arm').disabled=true;
    const label=kind==='cal'?'Calibración':'Habilitación de simulación';
    function step(){
        if(preparation!==job)return;
        const now=performance.now();
        if(document.hidden||!document.hasFocus()||!tracker){halt('Ventana o cámara no disponible');return;}
        const fresh=now-lastFrame<=200;
        let valid=false;
        if(fresh&&kind==='cal'){
            const l=hands.Left,r=hands.Right;
            valid=Boolean(l?.open&&r?.open&&!l.pinch&&!r.pinch&&Math.abs(l.angle)<=30&&Math.abs(r.angle)<=30);
        }else if(fresh&&neutral){
            const g=interpret(hands,neutral,13,Number($('threshold').value));
            valid=g.code===13&&g.label==='Neutral'&&!g.ambiguous;
        }
        if(valid)job.readySince??=now;else job.readySince=null;
        const remaining=Math.max(0,Math.ceil((5000-(now-started))/1000));
        prepStatus.textContent=label+' en '+remaining+' s · ambas palmas abiertas, dedos arriba'+(valid?' · posición válida':'');
        if(now-started<5000)return;
        clearInterval(job.timer);preparation=null;$('cal').disabled=false;$('arm').disabled=false;
        if(!valid||job.readySince===null||now-job.readySince<250){
            const msg='No se completó: mantén ambas palmas abiertas y verticales durante la cuenta regresiva.';
            prepStatus.textContent=msg;log(msg);return;
        }
        try{
            if(kind==='cal'){
                neutral=calibrate(hands);prepStatus.textContent='Centro calibrado ✓ · Ahora pulsa Habilitar simulación.';log('Centro calibrado');
            }else{
                local.neutral=true;
                if(!local.arm())throw Error('No se pudo habilitar la simulación');
                $('arm').textContent='Deshabilitar simulación';prepStatus.textContent='Simulación habilitada ✓ · Realiza un gesto.';log('Simulación habilitada');
            }
        }catch(e){halt('Preparación fallida');prepStatus.textContent=e.message;log(e.message);}
    }
    job.timer=setInterval(step,100);step();
}
function buttons(){$('validate').disabled=!(api.token&&healthOK&&rdOK&&ws.ready);}
function halt(reason){cancelPreparation(reason);stable.reset();local.stop(reason);$('arm').textContent='Habilitar simulación';say('gesture','DETENER · '+reason);if(!preparation)prepStatus.textContent='DETENER · '+reason;}
function close(){epoch++;starting=false;cancelAnimationFrame(raf);closeCamera($('video'));tracker?.task.close();tracker=null;neutral=null;hands={};lastFrame=-Infinity;lastVideo=-1;halt('Cámara cerrada');$('canvas').getContext('2d').clearRect(0,0,$('canvas').width,$('canvas').height);say('tracking','Cámara cerrada');$('open').disabled=false;}
function draw(result){const v=$('video'),c=$('canvas');if(c.width!==v.videoWidth||c.height!==v.videoHeight){c.width=v.videoWidth;c.height=v.videoHeight;}const ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.save();ctx.translate(c.width,0);ctx.scale(-1,1);const drawer=new tracker.DrawingUtils(ctx);result.landmarks.forEach(p=>{drawer.drawConnectors(p,tracker.connections,{color:'#0284c7',lineWidth:2});drawer.drawLandmarks(p,{color:'#eab308',radius:3,lineWidth:1});});ctx.restore();result.landmarks.forEach((p,i)=>{const cat=(result.handednesses??result.handedness)?.[i]?.[0];let side=cat?.categoryName;if(side!=='Left'&&side!=='Right')return;if($('swap').checked)side=side==='Left'?'Right':'Left';const label=side==='Left'?'Izquierda':'Derecha';const x=Math.max(2,Math.min(c.width-90,(1-p[0].x)*c.width)),y=Math.max(20,Math.min(c.height-2,p[0].y*c.height));ctx.font='bold 16px system-ui';ctx.fillStyle='#16334d';ctx.fillRect(x,y-19,88,22);ctx.fillStyle='white';ctx.fillText(label,x+4,y-3);});}
function frame(now){if(!tracker)return;raf=requestAnimationFrame(frame);const v=$('video');if(v.readyState<2||v.currentTime===lastVideo||now-lastFrame<1000/CONFIG.fps)return;lastVideo=v.currentTime;lastFrame=now;try{const result=tracker.task.detectForVideo(v,now);draw(result);hands={};const names=[];result.landmarks.forEach((p,i)=>{const cat=(result.handednesses??result.handedness)?.[i]?.[0];let side=cat?.categoryName;if(side!=='Left'&&side!=='Right')return;if($('swap').checked)side=side==='Left'?'Right':'Left';if(hands[side]){hands[side]=null;return;}const mirrored=p.map(q=>({...q,x:1-q.x}));hands[side]=geometry(mirrored,v.videoWidth/v.videoHeight);names.push((side==='Left'?'Izquierda':'Derecha')+' · lateralidad '+Math.round((cat.score??0)*100)+'%');});say('tracking',names.join(' | ')||'Sin manos');const g=interpret(hands,neutral,stable.active,Number($('threshold').value));const code=stable.update(g,now);say('gesture',g.label+' · '+COMMANDS[code]);if(g.urgent&&g.code===13&&g.label!=='Neutral'){halt(g.label);return;}if(g.ambiguous){local.neutral=false;if(code===13&&local.armed)halt(g.label);return;}local.update(code,now,true);local.neutral=!g.ambiguous&&g.code===13;}catch(e){close();log('Error inferencia: '+e.message);}}
$('open').onclick=async()=>{if(starting||tracker)return;starting=true;const id=++epoch;$('open').disabled=true;try{say('tracking','Cargando modelo y WASM…');const t=await createTracker();if(id!==epoch){t.task.close();return;}tracker=t;await openCamera($('video'),()=>id===epoch);if(id!==epoch)return;$('video').srcObject.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(id===epoch)close();}));say('tracking','Cámara activa');raf=requestAnimationFrame(frame);log('Cámara iniciada');}catch(e){if(id===epoch){close();log(e.message);say('tracking',e.message);}}finally{if(id===epoch)starting=false;}};
$('close').onclick=close;$('cal').onclick=()=>prepare('cal');$('swap').onchange=()=>{neutral=null;halt('Lateralidad modificada');};$('threshold').oninput=()=>{say('degrees',$('threshold').value+'°');halt('Umbral modificado');};$('arm').onclick=()=>{if(local.armed){halt('Deshabilitado');prepStatus.textContent='Simulación deshabilitada.';return;}prepare('arm');};$('stop').onclick=()=>halt('Botón DETENER');document.addEventListener('keydown',e=>{if(e.key==='Escape')halt('Tecla Escape');});window.addEventListener('blur',()=>halt('Ventana sin foco'));document.addEventListener('visibilitychange',()=>{if(document.hidden)close();});window.addEventListener('pagehide',()=>{close();ws.close();api.clear();});window.addEventListener('offline',()=>{halt('Sin red');healthOK=rdOK=false;indicator('api','Sin conexión');indicator('rds','Sin verificar');buttons();});
$('login').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('logout').disabled=true;halt('Inicio de sesión');ws.close();api.clear();rdOK=false;try{const pending=api.login($('email').value.trim(),$('password').value);$('password').value='';await pending;rdOK=true;indicator('rds','Consulta correcta',true);say('session','Comprador autenticado · vehículo 1');ws.start(api);log('Catálogo autorizado recuperado');}catch(e){say('session',e.message);indicator('rds','Sin verificar');}finally{b.disabled=false;$('logout').disabled=false;buttons();}};
$('logout').onclick=()=>{halt('Sesión cerrada');ws.close();api.clear();rdOK=false;indicator('rds','Sin verificar');say('session','Sin sesión');buttons();};$('validate').onclick=async()=>{if(!api.token||!healthOK||!rdOK||!ws.ready)return;const code=lastCode;try{say('http','Validando '+COMMANDS[code]);const d=await api.validate(code);say('http','Autorizado · '+d.comando+' · ejecutado: false');log('Validación HTTP correcta, sin movimiento');}catch(e){halt('Error HTTP');say('http',e.message);}};
async function health(){try{const d=await api.health();healthOK=d.estado==='activo';indicator('api',healthOK?'Disponible':'Sin verificar',healthOK);}catch{healthOK=false;indicator('api','Sin verificar');if(api.token&&local.armed)halt('API no disponible');}buttons();}void health();setInterval(health,30000);setInterval(()=>{const t=performance.now();local.tick(t);if(local.armed&&t-lastFrame>200)halt('Datos atrasados');if(api.token&&Date.now()>=api.expires)$('logout').click();},50);
