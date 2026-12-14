import {AutoDemo,VirtualMusic} from './extras.js';
import {resetVirtual} from './reset-virtual.mjs';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {treadPose} from './kinematics.js';
import {elbowAngleDeg} from './demo-motion.js';
import {Simulation,COMMANDS} from './simulation.js';
const el=id=>document.getElementById(id), stage=el('stage'),canvas=el('view');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.83;
const scene=new THREE.Scene();scene.background=new THREE.Color(0xe3e9f0);scene.fog=new THREE.Fog(0xe3e9f0,1.3,3);
const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();const env=pmrem.fromScene(room,.04);scene.environment=env.texture;scene.environmentIntensity=.75;room.dispose();pmrem.dispose();
const camera=new THREE.PerspectiveCamera(38,1,.005,5);const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.enablePan=false;orbit.minDistance=.11;orbit.maxDistance=.85;orbit.maxPolarAngle=Math.PI/2-.04;
const hemi=new THREE.HemisphereLight(0xffffff,0x8e97a1,.52);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xfff5e5,1.5);sun.position.set(-.4,.8,.5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-.8,right:.8,top:.8,bottom:-.8,near:.01,far:2.5});sun.shadow.normalBias=.0004;sun.shadow.bias=-.0001;scene.add(sun,sun.target);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(4,4),new THREE.MeshStandardMaterial({color:0xcbd3dc,roughness:.96}));floor.rotation.x=-Math.PI/2;floor.position.y=-.0002;floor.receiveShadow=true;scene.add(floor);const grid=new THREE.GridHelper(2,20,0xa8b6c2,0xc7d1d9);grid.position.y=.00005;scene.add(grid);
const cfg=await fetch('./assets/armo.geometry.json').then(r=>{if(!r.ok)throw Error('No se encontró la geometría');return r.json();});const gltf=await new GLTFLoader().loadAsync('./assets/armo_970_v1.glb',e=>{if(e.total)el('loading').textContent=`Cargando modelo ${Math.round(e.loaded/e.total*100)}%`;});
scene.add(gltf.scene);const find=n=>{const o=gltf.scene.getObjectByName(n);if(!o)throw Error('Nodo faltante: '+n);return o;};const root=find('armo_root'),turret=find('turret'),boom=find('boom'),stick=find('stick'),bucket=find('bucket');if(bucket.parent!==stick||stick.parent!==boom)throw Error('Jerarquía inesperada');gltf.scene.traverse(o=>{if(o.isMesh){o.castShadow=!o.name.startsWith('mark_');o.receiveShadow=true;const colors={yellow:0xe4a51a,yellow_edge:0xbe8113,rubber:0x25282c,tread:0x30343a,gray:0x7b8188,steel:0xa7afb6,glass:0x29343e};if(Object.hasOwn(colors,o.material.name))o.material.color.setHex(colors[o.material.name]);}});
const led=find('roof_led');led.material=led.material.clone();const lamp=new THREE.PointLight(0xffdc43,0,.12,2);lamp.position.set(0,0,.005);led.add(lamp);let lightsOn=false;function setLights(on){lightsOn=on;led.material.emissive.setHex(on?0xffce32:0x000000);led.material.emissiveIntensity=on?1.3:0;lamp.intensity=on?.008:0;}setLights(false);
const treads=['left','right'].map(side=>Array.from({length:40},(_,i)=>find(`track_${side}_tread_${String(i).padStart(2,'0')}`)));const pathLength=(2*cfg.track.straightLengthMm+2*Math.PI*cfg.track.nominalPathRadiusMm)*.001;
const pistons=cfg.pistons.map(p=>({name:p.name,cyl:find(p.name+'_cylinder'),rod:find(p.name+'_rod'),base:find(p.name+'_base_pin'),end:find(p.name+'_end_pin'),rodLen:p.poseLengthMm*.001*(1-p.bodyFraction)}));const clearanceMeshes=await fetch('./assets/demo-clearance.json').then(r=>{if(!r.ok)throw Error('Falta filtro geométrico DEMO');return r.json();});const sim=new Simulation(cfg,clearanceMeshes);const demo=new AutoDemo(sim),music=new VirtualMusic();let musicPending=false,audioRequest=0,audioError=false;const extras=['music','speed','lights','demo'];const axisZ=new THREE.Vector3(0,0,1);const v=a=>new THREE.Vector3(...a);
function frameCamera(){orbit.target.set(sim.pose.x+.035,.035,sim.pose.z);camera.position.copy(orbit.target).add(new THREE.Vector3(.14,.095,-.18).multiplyScalar(Math.max(1,1.15/camera.aspect)));orbit.update();}
function segment(mesh,a,b,scale=1){const dir=b.clone().sub(a);mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(axisZ,dir.normalize());mesh.scale.z=scale;}
let lastX=0,lastZ=0;function apply(){root.position.set(sim.pose.x,0,sim.pose.z);root.rotation.y=sim.pose.yaw;turret.rotation.y=sim.q.turret;boom.rotation.z=sim.q.boom;stick.rotation.z=sim.q.stick;bucket.rotation.z=0;const unyaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-sim.q.turret);const local=a=>v(a).sub(new THREE.Vector3(0,.023,0)).applyQuaternion(unyaw);for(const p of sim.segments()){const o=pistons.find(x=>x.name===p.name),a=local(p.a),b=local(p.b),c=local(p.cylinder[1]);segment(o.cyl,a,c);segment(o.rod,c,b,p.exposedLength/o.rodLen);o.base.position.copy(a);o.end.position.copy(b);}
 treads.forEach((list,j)=>list.forEach((o,i)=>{const t=treadPose(i*pathLength/list.length+sim.dist[j]%pathLength,cfg);o.position.set(t.x,t.y,0);o.rotation.z=t.angle;}));const shift=new THREE.Vector3(sim.pose.x-lastX,0,sim.pose.z-lastZ);camera.position.add(shift);orbit.target.add(shift);lastX=sim.pose.x;lastZ=sim.pose.z;}
function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}}new ResizeObserver(resize).observe(stage);resize();frameCamera();apply();

// Only messages from the embedding ARMO panel, same origin, no physical transport.
let lastSeq=0,ready=true,real=false;const report=(type,details={})=>parent.postMessage({protocol:'armo-panel-v1',type,...details},location.origin);
let storedStep=false;
const stop=(why='STOP virtual',notify=true)=>{if(storedStep&&notify)report('demo-interrupted',{reason:why});storedStep=false;sim.stop(why);demo.cancel(why);if(!real)music.stop();};
let audioToken=0,realMusicState='unknown';
function silence(){audioToken++;music.stop();}
function setRealMusic(state){realMusicState=state;if(state!=='on'){silence();return;}if(!document.hidden&&!music.running)void music.start();}
window.addEventListener('message',async e=>{const d=e.data;if(!ready||parent===window||e.source!==parent||e.origin!==location.origin||d?.protocol!=='armo-panel-v1'||!Number.isSafeInteger(d.seq)||d.seq<=lastSeq)return;lastSeq=d.seq;
 if(d.type==='stop'){audioToken++;stop('STOP virtual',false);return;}
 if(d.type==='mode'){silence();stop();real=d.code==='real';realMusicState='unknown';setLights(false);el('loading').textContent=real?'REAL · Pose estimada por WSS':'VIRTUAL · Pose estimada';return;}
 if(real&&d.type==='music-state'&&['on','off','unknown'].includes(d.code)){setRealMusic(d.code);return;}
 if(real&&d.type==='lights-state'&&['on','off','unknown'].includes(d.code)){setLights(d.code==='on');return;}
 if(d.type==='real-move'&&real&&!document.hidden&&[1,2,3,4,9,10,11,12].includes(d.code)){demo.cancel('Evento WSS');sim.start(d.code,'wss',performance.now(),2000);return;}
 if(document.hidden)return;
 if(d.type==='reset-virtual'){
  let ok=false;try{ok=resetVirtual({real,storedStep,sim,demo,stop,clearAudio:()=>{audioToken++;silence();},clearLights:()=>{realMusicState='unknown';setLights(false);},redraw:()=>{lastX=sim.pose.x;lastZ=sim.pose.z;apply();frameCamera();}});}catch(e){stop('Error al reiniciar escenario',false);}
  report('virtual-reset',{ok});return;
 }
 if(d.type==='demo-pause'&&!real){sim.stop('Pausa virtual');return;}
 if(d.type==='demo-step'&&!real){
  const {code,duration}=d.code||{};if(!Number.isSafeInteger(code)||code<1||code>13||!Number.isSafeInteger(duration)||duration<1||duration>10000){stop('Paso inválido');return;}
  demo.cancel('DEMO almacenada');sim.stop('Paso virtual');storedStep=true;
  if([1,2,3,4,9,10,11,12].includes(code)){if(duration>2000||!sim.start(code,'stored-demo',performance.now(),duration))stop('Paso no representable');return;}
  if(code===5){if(music.running){audioToken++;music.stop();}else{const t=++audioToken;await music.start();if(t!==audioToken)music.stop();}}
  if(code===6)sim.setFast(sim.speedFactor===1);
  if(code===7)setLights(!lightsOn);
  // Código 8 es una pulsación interna del juguete: no anidar otra DEMO.
  return;
 }
 if(!real&&d.type==='move'&&[1,2,3,4,9,10,11,12].includes(d.code)){demo.cancel('Control manual');sim.startHeld(d.code,'panel',performance.now());return;}
 if(d.type!=='extra')return;
 if(!real&&d.code===5){if(music.running){audioToken++;music.stop();}else{const t=++audioToken;await music.start();if(t!==audioToken)music.stop();}}
 if(d.code===6){stop('Cambio de velocidad');sim.setFast(sim.speedFactor===1);}
 if(!real&&d.code===7)setLights(!lightsOn);
 if(!real&&d.code===8){if(demo.running)stop('DEMO cancelado');else{stop('Inicio DEMO');demo.start(performance.now());}}
});
window.addEventListener('blur',()=>{audioToken++;stop('Pérdida de foco del visor');});document.addEventListener('visibilitychange',()=>{if(document.hidden){silence();stop('Pantalla oculta del visor');}else if(real&&realMusicState==='on'){setRealMusic('on');}});window.addEventListener('pagehide',()=>{silence();stop();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;silence();stop('Contexto gráfico perdido');report('error');el('loading').textContent='Contexto gráfico perdido';});
el('camera').onclick=()=>{stop();frameCamera();};el('full').onclick=async()=>{stop();try{if(document.fullscreenElement)await document.exitFullscreen();else await stage.requestFullscreen();}catch{}};
el('loading').textContent='VIRTUAL · Pose estimada';report('ready');let prev=performance.now();function loop(now){requestAnimationFrame(loop);const dt=Math.max(0,(now-prev)/1000);prev=now;if(!ready)return;const activeStored=sim.active?.owner==='stored-demo';sim.step(now,dt);if(storedStep&&activeStored&&!sim.active&&sim.reason!=='Duración agotada / reloj inválido')stop(sim.reason);demo.tick(now);music.tick();apply();orbit.update();renderer.render(scene,camera);el('fps').textContent=COMMANDS[sim.last]||'DETENER';}requestAnimationFrame(loop);
