'use strict';
(()=>{
 const $=id=>document.getElementById(id),api='https://vehiculo-iot.duckdns.org/v43';
 const clave=$('clave45'),correo=$('correo45'),estado=$('estado45'),btn=$('entrar45');
 try{ARMO45.clear(sessionStorage);}catch{}
 $('ver45').addEventListener('click',()=>{const show=clave.type==='password';clave.type=show?'text':'password';$('ver45').textContent=show?'Ocultar':'Mostrar';$('ver45').setAttribute('aria-pressed',String(show));});
 async function login(path,body){const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);try{const r=await fetch(api+path,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),cache:'no-store',signal:c.signal});if(!r.ok)return {status:r.status};return {status:r.status,data:await r.json()};}finally{clearTimeout(timer);}}
 $('login45').addEventListener('submit',async e=>{e.preventDefault();if(btn.disabled)return;btn.disabled=true;estado.textContent='Verificando acceso…';let body={correo:correo.value.trim(),password:clave.value};try{
  let role='administrador',r=await login('/admin/auth/login',body),first=r.status;
  if(!r.data&&(first===401||first===429)){role='comprador';r=await login('/usuario/auth/login',body);}
  if(!r.data){if(r.status===429||first===429)throw Error('Demasiados intentos. Intenta más tarde.');if(r.status===401)throw Error('Correo o contraseña incorrectos.');throw Error('Inicio de sesión no disponible (HTTP '+r.status+').');}
  ARMO45.store(sessionStorage,role,r.data);clave.value='';location.replace(role==='administrador'?'administracion.html':'comprador.html');
 }catch(err){try{ARMO45.clear(sessionStorage);}catch{};estado.textContent=err.name==='AbortError'?'La API no respondió a tiempo.':err.message||'No se pudo iniciar sesión.';}finally{body.password='';clave.value='';btn.disabled=false;}});
 if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
})();
