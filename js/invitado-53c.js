'use strict';
// V5.3c: consulta real de disponibilidad. No simular ni emitir órdenes sin transporte verificado.
(()=>{const button=document.getElementById('guestConsultar'),status=document.getElementById('guestAutorizacion');if(!button||!status)return;
let pending=false;
async function consultar(){if(pending)return;pending=true;button.disabled=true;status.textContent='Consultando disponibilidad en AWS…';
try{const r=await fetch('https://vehiculo-iot.duckdns.org/v43/invitado/exhibicion/disponibles',{method:'GET',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();status.textContent=Array.isArray(d)&&d.length===0?'Sin unidades disponibles para exhibición.': 'API de exhibición respondió. Falta verificar sesión y transporte físico antes de habilitar.';}
catch(e){status.textContent='Disponibilidad no verificada: '+e.message;}finally{pending=false;button.disabled=false;}}
button.addEventListener('click',consultar);void consultar();
})();