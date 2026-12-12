import {CONFIG} from './config.js';
export class WSClient{
 constructor({state,event,fault}){Object.assign(this,{state,event,fault});this.active=false;this.attempt=0;this.socket=null;}
 get online(){return this.socket?.readyState===WebSocket.OPEN;}
 start(){if(this.active||document.hidden)return;this.active=true;this.attempt=0;this.open();}
 stop(){this.active=false;clearTimeout(this.retry);clearTimeout(this.connectTimer);const old=this.socket;this.socket=null;old?.close();this.state('Cerrado');}
 open(){if(!this.active||document.hidden)return;this.state('Conectando');let ws;try{ws=this.socket=new WebSocket(CONFIG.ws);}catch{this.schedule();return;}this.connectTimer=setTimeout(()=>{if(this.socket===ws&&!this.online)ws.close();},10000);
 ws.onopen=()=>{if(this.socket!==ws)return;clearTimeout(this.connectTimer);this.state('En línea');};ws.onmessage=e=>{if(this.socket!==ws)return;try{const data=JSON.parse(e.data);if(Number(data?.id_vehiculo)===CONFIG.vehicle)this.event(data);}catch{}};
 ws.onerror=()=>{if(this.socket===ws){this.state('Error');this.fault();}};
 ws.onclose=()=>{if(this.socket!==ws)return;clearTimeout(this.connectTimer);this.socket=null;this.state('Desconectado');this.fault();this.schedule();};}
 schedule(){if(!this.active||document.hidden||this.attempt>=4){this.active=false;return;}this.retry=setTimeout(()=>this.open(),Math.min(1000*2**this.attempt++,8000));}
}
