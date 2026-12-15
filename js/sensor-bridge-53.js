// Same-origin local bridge. No credentials or raw sensor data cross the frame.
export function makeSensorBridge(kind){
 const embedded=window.parent!==window&&new URLSearchParams(location.search).get('integrado')==='1';
 let seq=0,last=13;
 if(embedded){
  document.querySelector('header')?.setAttribute('hidden','');
  const form=document.getElementById('login');if(form)form.closest('.card')?.setAttribute('hidden','');
  document.getElementById('validate')?.setAttribute('hidden','');
  const status=document.createElement('p');status.className='alert alert-info py-2';status.textContent='CONTROL comprador · sesión del panel principal · solo gemelo virtual. No se requiere otro login.';
  document.querySelector('main')?.prepend(status);
  const style=document.createElement('style');style.textContent='[hidden]{display:none!important} main.container{max-width:none!important}';document.head.append(style);
 }
 return {embedded,report(code){if(!embedded||!Number.isSafeInteger(code)||code===last)return;last=code;window.parent.postMessage({protocol:'armo-sensor-local-v1',kind,seq:++seq,code,at:Date.now()},location.origin);}};
}
