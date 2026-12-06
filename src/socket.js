import {socketUrl,vehicle} from './config.js';
export function connect(status,event) {
  let ws,timer,attempt=0,paused=false;
  function open() {
    if(paused) return;
    status(attempt?'Reconectando':'Conectando');
    const socket=new WebSocket(socketUrl);ws=socket;
    socket.onopen=()=>{if(ws===socket){attempt=0;status('En línea');}};
    socket.onmessage=e=>{
      if(ws!==socket || typeof e.data!=='string' || e.data.length>65536) return;
      let data;
      try{data=JSON.parse(e.data);}catch{return;}
      if(data?.id_vehiculo===vehicle && typeof data.tipo==='string') event(data);
    };
    socket.onerror=()=>{if(ws===socket){status('Desconectado');socket.close();}};
    socket.onclose=()=>{
      if(ws!==socket || paused) return;
      status('Desconectado');attempt++;
      timer=setTimeout(open,Math.min(15000,800*2**Math.min(attempt,5))+Math.random()*300);
    };
  }
  window.addEventListener('pagehide',()=>{paused=true;clearTimeout(timer);ws?.close();ws=null;});
  window.addEventListener('pageshow',()=>{if(paused){paused=false;open();}});
  open();
}
