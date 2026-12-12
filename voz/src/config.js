export const CONFIG=Object.freeze({api:'https://vehiculo-iot.duckdns.org',ws:'wss://vehiculo-iot.duckdns.org/ws/vehiculo/1',vehicle:1,timeout:10000,voiceTimeout:35000,maxBytes:2*1024*1024,maxAudioMs:8000,proposalMs:10000,benchEnabled:false});
export const CODES=Object.freeze({1:'AVANZAR',2:'RETROCEDER',3:'GIRAR PLATAFORMA IZQUIERDA',4:'GIRAR PLATAFORMA DERECHA',5:'MÚSICA',6:'CAMBIAR VELOCIDAD',7:'LUZ LED',8:'DEMO',9:'EXCAVAR',10:'DESCARGAR PALA',11:'GIRAR VEHÍCULO IZQUIERDA',12:'GIRAR VEHÍCULO DERECHA',13:'DETENER'});
export const MOVEMENTS=new Set([1,2,3,4,9,10,11,12]);
