'use strict';
(()=>{
 const $=id=>document.getElementById(id), form=$('login45'), user=$('correo45'), pass=$('clave45'), status=$('estado45'), button=$('entrar45');
 try{sessionStorage.removeItem('armo.45b.transfer');sessionStorage.removeItem('armo.45c.control');}catch{}
 $('ver45').addEventListener('click',()=>{const show=pass.type==='password';pass.type=show?'text':'password';$('ver45').textContent=show?'Ocultar':'Mostrar';$('ver45').setAttribute('aria-pressed',String(show));});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(button.disabled)return;button.disabled=true;status.textContent='Verificando acceso…';
  const ac=new AbortController(), timer=setTimeout(()=>ac.abort(),15000);
  try{
   const r=await fetch('https://vehiculo-iot.duckdns.org/v43/usuario/auth/login-operador',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({usuario:user.value.trim(),contrasena:pass.value}),cache:'no-store',redirect:'error',signal:ac.signal});
   if(!r.ok)throw Error(({401:'Usuario o contraseña incorrectos.',403:'Operador sin unidad autorizada.',404:'Acceso Usuario1 pendiente de configurar en AWS.',429:'Demasiados intentos. Intenta más tarde.',503:'Acceso de operador no disponible.'})[r.status]||'Error de acceso (HTTP '+r.status+').');
   const data=await r.json();const entrada=ARMO45.prepare('comprador',data);
   ARMO45C.store(sessionStorage,entrada.token,entrada.expires,1);
   pass.value='';location.replace('control-comprador.html');
  }catch(err){status.textContent=err.name==='AbortError'?'La API no respondió a tiempo.':err.message||'No se pudo iniciar sesión.';}
  finally{clearTimeout(timer);pass.value='';button.disabled=false;}
 });
 if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
})();
