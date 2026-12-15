'use strict';
(() => {
 const panel=document.getElementById('panelVehiculos');
 if(!panel)return;
 const nav=document.createElement('nav');nav.className='armo-tabs';nav.setAttribute('aria-label','Secciones del comprador');
 const tabs=[['control','CONTROL'],['monitor','MONITOREO']].map(([key,label])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>show(key));nav.append(b);return {key,b};});
 function show(key){panel.dataset.armoTab=key;if(key==="monitor")window.dispatchEvent(new Event("armo:monitor-visible"));for(const t of tabs)t.b.setAttribute('aria-pressed',String(t.key===key));}
 panel.prepend(nav);show('control');
 const observe=new MutationObserver(()=>{if(panel.classList.contains('oculto'))show('control');});observe.observe(panel,{attributes:true,attributeFilter:['class']});
})();
