'use strict';
// Bridge exclusively local. Does not access API, JWT, WebSocket or the coordinator.
window.ArmoPanelGemelo=class {
 constructor({canOpen,onChange}){
  this.canOpen=canOpen;this.onChange=onChange;this.activo=false;this.listo=false;this.seq=0;this.frame=null;this.mode="virtual";
  this.panel=document.querySelector('#pantallaControl .zona-controles-principales').closest('section');
  this.button=document.createElement('button');this.button.type='button';this.button.id='armo-gemelo-toggle';this.button.textContent='Gemelo digital';this.button.setAttribute('aria-expanded','false');
  this.label=document.createElement('span');this.label.className='armo-gemelo-status';this.label.setAttribute('role','status');
  const bar=document.createElement('div');bar.className='armo-gemelo-bar';bar.append(this.button,this.label);this.panel.querySelector('h2').after(bar);
  // Estado observado por el operador; nunca origina una orden REST.
  this.extraState={5:'unknown',7:'unknown'};this.extraSelect={};
  this.extraBox=document.createElement('span');this.extraBox.hidden=true;this.extraBox.style.fontSize='11px';this.extraBox.title='Ajusta según lo observado en la excavadora. Estado estimado, sin sensores.';
  for(const [code,name] of [[5,'Música'],[7,'Luz']]){
   const label=document.createElement('label');label.textContent=name+' est.: ';label.style.marginRight='6px';
   const select=document.createElement('select');select.setAttribute('aria-label',name+' física observada');select.style.cssText='font:inherit;color:#334155;background:#fff;border:1px solid #b9cbdc;border-radius:5px;max-width:100%;padding:2px';
   for(const [v,t] of [['unknown','Sin confirmar'],['on','Encendida'],['off','Apagada']]){const option=document.createElement('option');option.value=v;option.textContent=t;select.append(option);}
   select.addEventListener('change',()=>{if(this.mode==='real'&&this.activo&&this.listo)this.setExtraState(code,select.value);});
   this.extraSelect[code]=select;label.append(select);this.extraBox.append(label);
  }
  bar.append(this.extraBox);
  this.box=document.createElement('div');this.box.className='armo-gemelo-box';this.box.hidden=true;bar.after(this.box);
  this.button.onclick=()=>{if(this.activo)this.close();else if(this.canOpen())this.open();else this.label.textContent='Bloquea REST y finaliza cualquier operación primero.';};
  window.addEventListener('message',e=>{if(!this.activo||!this.frame||e.source!==this.frame.contentWindow||e.origin!==location.origin||e.data?.protocol!=='armo-panel-v1')return; if(e.data.type==='ready'){this.listo=true;this.label.textContent='VIRTUAL · REST bloqueado';this.onChange();}else if(e.data.type==='demo-interrupted'){this.onDemoInterrupted?.(e.data.reason);}else if(e.data.type==='virtual-reset'){this.onVirtualReset?.(e.data.ok===true);}else if(e.data.type==='error'){this.listo=false;this.label.textContent='Error del visor; cierra y vuelve a abrir.';this.onChange();}});
  window.addEventListener('blur',()=>this.stop());document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop();});window.addEventListener('pagehide',()=>this.stop());
  new MutationObserver(()=>{if(this.activo&&(!this.panel.classList.contains('vista-activa')||!this.panel.getClientRects().length))this.close();}).observe(document.querySelector('#pantallaControl'),{attributes:true,subtree:true,attributeFilter:['class','hidden']});
 }
 open(){if(this.activo||!this.canOpen())return;this.activo=true;this.listo=false;this.seq=0;this.mode="virtual";this.panel.classList.add('armo-gemelo-abierto');this.box.hidden=false;this.button.setAttribute('aria-expanded','true');this.button.textContent='Cerrar gemelo digital';this.label.textContent='Cargando · REST bloqueado';this.onChange();const frame=document.createElement('iframe');frame.title='Vista 3D virtual ARMO';frame.src='./gemelo-digital/visor-panel.html';frame.allow='fullscreen';this.frame=frame;this.box.replaceChildren(frame);}
 setMode(mode){if(this.mode===mode)return;this.mode=mode;this.stop();this.label.textContent=mode==="real"?"REAL · Pose estimada por WSS":"VIRTUAL · REST bloqueado";this.send("mode",mode);this.resetExtras();this.extraBox.hidden=mode!=='real';}
 close(){if(!this.activo)return;this.stop();this.activo=false;this.listo=false;this.frame?.remove();this.frame=null;this.box.hidden=true;this.panel.classList.remove('armo-gemelo-abierto');this.button.setAttribute('aria-expanded','false');this.button.textContent='Gemelo digital';this.label.textContent='';this.extraBox.hidden=true;this.resetExtras();this.onChange();}
 resetExtras(){for(const code of [5,7]){this.extraState[code]='unknown';this.extraSelect[code].value='unknown';}}
 setExtraState(code,state){if(this.mode!=='real'||!this.activo||!this.listo||![5,7].includes(code)||!['unknown','on','off'].includes(state))return false;this.extraState[code]=state;this.extraSelect[code].value=state;return this.send(code===5?'music-state':'lights-state',state);}
 send(type,code){if(!this.activo||!this.frame||(!this.listo&&type!=='stop'))return false;
  if(this.mode==='real'&&type==='extra'&&[5,7].includes(code)){const old=this.extraState[code];return this.setExtraState(code,old==='on'?'off':old==='off'?'on':'unknown');}
  this.frame.contentWindow.postMessage({protocol:'armo-panel-v1',type,code,seq:++this.seq},location.origin);return true;}
 move(tipo,dir){const map={direccion:{arriba:1,abajo:2,izquierda:3,derecha:4},brazo:{arriba:10,abajo:9,izquierda:11,derecha:12}};const code=map[tipo]?.[dir];return code?this.send('move',code):this.stop();}
 extra(i){return this.send('extra',[5,6,7,8][i]);}
 stop(){return this.send('stop',13);}
};
