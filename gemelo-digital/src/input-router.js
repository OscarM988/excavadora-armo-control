// Exclusivamente virtual. Un gesto activo; ningún acceso a REST/WSS.
export function sector(dx,dy,r,map,deadzone=.18){
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||!Number.isFinite(r)||r<=0||Math.hypot(dx,dy)<=r*deadzone)return null;
 return Math.abs(dx)>Math.abs(dy)?(dx<0?map.left:map.right):(dy<0?map.up:map.down);
}
export class InputRouter{
 constructor(sim,clock=()=>performance.now(),onManual=()=>{}){this.onManual=onManual;this.sim=sim;this.clock=clock;this.owner=null;this.code=null;}
 claim(owner){if(this.owner!==owner){this.onManual();this.sim.stop('Cambio de entrada');this.owner=owner;this.code=null;}}
 move(owner,code){if(this.owner!==owner||this.code===code)return false;this.code=code;if(code===null){this.sim.release(owner);return false;}return this.sim.startHeld(code,owner,this.clock());}
 release(owner){if(this.owner!==owner)return;this.sim.release(owner);this.owner=null;this.code=null;}
 stop(reason='STOP virtual'){this.owner=null;this.code=null;this.sim.stop(reason);}
 pulse(code){this.onManual();this.stop('Cambio de entrada');return this.sim.start(code,'accessible',this.clock(),250);}
}
export function bindControls(sim,{ready,ui,onManual=()=>{},onStop=()=>{}}){
 const router=new InputRouter(sim,()=>performance.now(),onManual),pads=[...document.querySelectorAll('.joystick-base')],buttons=[...document.querySelectorAll('[data-c]')];
 const keys={KeyW:1,KeyS:2,KeyA:11,KeyD:12,KeyI:9,KeyK:10,KeyJ:3,KeyL:4};
 const arrow={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};
 const maps=new Map(pads.map(p=>[p,Object.fromEntries([...p.querySelectorAll('[data-dir]')].map(b=>[b.dataset.dir,+b.dataset.c]))]));
 function stop(reason){onStop(reason);router.stop(reason);ui();}
 for(const p of pads){
  const update=e=>{const b=p.getBoundingClientRect(),owner=`pointer:${e.pointerId}`;router.move(owner,sector(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2,Math.min(b.width,b.height)/2,maps.get(p)));ui();};
  p.addEventListener('pointerdown',e=>{if(!ready()||e.button!==0)return;e.preventDefault();p.setPointerCapture(e.pointerId);router.claim(`pointer:${e.pointerId}`);update(e);});
  p.addEventListener('pointermove',e=>{if(p.hasPointerCapture(e.pointerId)&&router.owner===`pointer:${e.pointerId}`)update(e);});
  for(const n of ['pointerup','pointercancel','lostpointercapture'])p.addEventListener(n,e=>{router.release(`pointer:${e.pointerId}`);ui();});
 }
 for(const b of buttons){b.disabled=false;b.addEventListener('click',e=>{if(e.detail===0&&ready()){router.pulse(+b.dataset.c);ui();}});}
 window.addEventListener('keydown',e=>{if(e.code==='Escape'||(e.code==='Space'&&!document.querySelector('dialog[open]'))){e.preventDefault();stop('STOP virtual');return;}if(!ready()||e.ctrlKey||e.altKey||e.metaKey||document.querySelector('dialog[open]')||e.target?.matches?.('input,textarea,[contenteditable=true]'))return;const pad=e.target instanceof Element?e.target.closest('.joystick-base'):null;const code=keys[e.code]||(pad&&maps.get(pad)?.[arrow[e.code]]);if(!code)return;e.preventDefault();if(!e.repeat){const owner=`key:${e.code}`;router.claim(owner);router.move(owner,code);ui();}});
 window.addEventListener('keyup',e=>{router.release(`key:${e.code}`);ui();});window.addEventListener('blur',()=>stop('Ventana sin foco'));document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Pestaña oculta');});window.addEventListener('pagehide',()=>stop('Página cerrada'));
 return {stop,buttons};
}
