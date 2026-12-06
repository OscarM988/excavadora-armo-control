export function joystick(pad, keys, allowed, change, stop, claim, relinquish) {
  let pointer=null, key=null, current='';
  const draw=value=>{pad.dataset.dir=Object.keys(keys).find(k=>keys[k]===value) || '';current=value;document.getElementById(pad.id+'-state').textContent=value?value.replaceAll('_',' '):'NEUTRAL';};
  function finish() {
    if(pointer===null && key===null && !current) return;
    const id=pointer;
    pointer=null;key=null;draw('');relinquish();
    if(id!==null && pad.hasPointerCapture(id)) pad.releasePointerCapture(id);
    stop();
  }
  function direction(value) {
    if(value===current) return;
    if(!value || !allowed(value)) {if(current){draw('');stop();} return;}
    draw(value);change(value);
  }
  function locate(e) {
    const box=pad.getBoundingClientRect();
    const x=e.clientX-box.left-box.width/2, y=e.clientY-box.top-box.height/2;
    if(Math.hypot(x,y)<box.width*.15) return direction('');
    direction(Math.abs(x)>Math.abs(y)?(x>0?keys.ArrowRight:keys.ArrowLeft):(y>0?keys.ArrowDown:keys.ArrowUp));
  }
  pad.addEventListener('pointerdown',e=>{
    if(!allowed() || e.button!==0 || pointer!==null || key!==null || !claim()) return;
    pad.focus();pointer=e.pointerId;pad.setPointerCapture(pointer);locate(e);
  });
  pad.addEventListener('pointermove',e=>{if(pointer===e.pointerId) locate(e);});
  for(const type of ['pointerup','pointercancel','lostpointercapture']) pad.addEventListener(type,e=>{if(e.pointerId===pointer) finish();});
  pad.addEventListener('keydown',e=>{
    if(!Object.hasOwn(keys,e.key)) return;
    e.preventDefault();
    if(!e.repeat && pointer===null && allowed(keys[e.key]) && claim()) {key=e.key;direction(keys[key]);}
  });
  pad.addEventListener('keyup',e=>{if(e.key===key) finish();});
  pad.addEventListener('blur',finish);window.addEventListener('blur',finish);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finish();});
  window.addEventListener('pagehide',finish);
  return finish;
}
