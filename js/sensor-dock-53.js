'use strict';
(function(){
const protocol='armo-sensor-local-v1',moves=new Set([1,2,3,4,9,10,11,12]);
window.ArmoSensorDock=class{
 constructor({panel,canUse,allowed,send,stop,changed,log}){
  Object.assign(this,{panel,canUse,allowed,send,stop,changed,log,active:false,frame:null,kind:null,seq:0,timer:null,check:null});
  const tools=document.createElement('div');tools.className='armo-sensor-tools';
  this.cv=this.button('Visión por computadora',()=>this.open('cv'));this.imu=this.button('Sensores inerciales',()=>this.open('imu'));this.exit=this.button('Volver a joysticks',()=>this.close('Control manual'));this.exit.className='armo-sensor-stop';this.exit.hidden=true;
  this.status=document.createElement('span');this.status.className='armo-sensor-status';this.status.setAttribute('role','status');this.status.textContent='Métodos alternativos · simulación local';
  this.focus=this.button('Ampliar sensor',()=>{if(!this.active)return;const on=this.workspace.classList.toggle('armo-focus-sensor');this.focus.textContent=on?'Ver ambos':'Ampliar sensor';this.focus.setAttribute('aria-pressed',String(on));});this.focus.hidden=true;this.focus.setAttribute('aria-pressed','false');tools.append(this.cv,this.imu,this.focus,this.exit,this.status);
  this.box=document.createElement('div');this.box.className='armo-sensor-frame';this.box.hidden=true;
  const controls=panel.querySelector('.zona-controles-principales');this.workspace=document.createElement('div');this.workspace.className='armo-sensor-workspace';this.workspace.hidden=true;this.workspace.append(this.box);controls.before(tools,this.workspace);this.twin=panel.querySelector('.armo-gemelo-box');this.anchor=document.createComment('gemelo-digital');this.twin?.before(this.anchor);
  window.addEventListener('message',e=>this.receive(e));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.close('Pantalla oculta');});
  window.addEventListener('pagehide',()=>this.close('Página cerrada'));
  window.addEventListener('offline',()=>this.close('Sin conexión'));
  window.addEventListener('blur',()=>setTimeout(()=>{if(this.active&&!document.hasFocus())this.close('Ventana sin foco');},100));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.active)this.close('DETENER');});
  this.sync();
 }
 button(label,action){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;}
 sync(){const ok=this.canUse();this.cv.disabled=!ok||this.kind==='cv';this.imu.disabled=!ok||this.kind==='imu';this.cv.setAttribute('aria-pressed',String(this.kind==='cv'));this.imu.setAttribute('aria-pressed',String(this.kind==='imu'));this.exit.hidden=!this.active;this.focus.hidden=!this.active;}
 open(kind){if(!this.canUse()||!['cv','imu'].includes(kind)||this.kind===kind)return;if(this.active)this.close('Cambio de método');if(!this.canUse())return;this.stop();this.active=true;this.kind=kind;this.seq=0;this.panel.classList.add('armo-sensors-active');this.workspace.hidden=false;this.box.hidden=false;if(this.twin)this.workspace.prepend(this.twin);const f=document.createElement('iframe');f.title=kind==='cv'?'Control local por cámara':'Control local por sensores';f.src=kind==='cv'?'laboratorio-cv/?integrado=1&v=53b':'laboratorio-inercial/?integrado=1&v=53b';f.allow=kind==='cv'?'camera; fullscreen':'accelerometer; gyroscope; magnetometer';this.frame=f;this.box.replaceChildren(f);this.status.textContent='Modo sensorial · gemelo virtual, sin órdenes REST';this.check=setInterval(()=>{if(!this.canUse())this.close('Control no disponible');},200);this.changed();this.log('Control sensorial local abierto: '+kind);}
 receive(e){const d=e.data;if(!this.active||!this.frame||e.source!==this.frame.contentWindow||e.origin!==location.origin||d?.protocol!==protocol||d.kind!==this.kind||!Number.isSafeInteger(d.seq)||d.seq<=this.seq||!Number.isFinite(d.at)||Math.abs(Date.now()-d.at)>1000)return;this.seq=d.seq;
  if(d.code===13){clearTimeout(this.timer);this.timer=null;this.stop();this.status.textContent='DETENER · gemelo virtual';return;}
  if(!this.canUse()||!moves.has(d.code)||!this.allowed(d.code)||this.timer!==null){return;}
  if(!this.send(d.code)){this.close('Visor no disponible');return;}
  this.status.textContent='Comando '+d.code+' · gemelo virtual, sin movimiento físico';
  this.timer=setTimeout(()=>{this.timer=null;this.stop();this.status.textContent='Pulso local terminado · DETENER';},500);
 }
 close(reason='Control manual'){if(!this.active)return;this.active=false;this.kind=null;clearTimeout(this.timer);this.timer=null;clearInterval(this.check);this.check=null;this.stop();this.frame?.remove();this.frame=null;this.box.hidden=true;if(this.twin)this.anchor.after(this.twin);this.workspace.hidden=true;this.workspace.classList.remove('armo-focus-sensor');this.focus.textContent='Ampliar sensor';this.focus.setAttribute('aria-pressed','false');this.panel.classList.remove('armo-sensors-active');this.status.textContent=reason+' · control sensorial cerrado';this.changed();}
};
})();
