// Fase 1: matemática aislada, sin red, sin REST/WSS, sin hardware.
// Coordenadas en metros, ángulos en radianes. Ninguna velocidad o límite físico se presupone.
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(v,s)=>v.map(x=>x*s);
const norm=v=>Math.hypot(...v);
const mm=v=>mul(v,0.001);
const identity=()=>[[1,0,0],[0,1,0],[0,0,1]];
const mv=(m,v)=>m.map(r=>r.reduce((s,x,i)=>s+x*v[i],0));
const mmul=(a,b)=>a.map(r=>b[0].map((_,i)=>r.reduce((s,x,k)=>s+x*b[k][i],0)));
const ry=a=>[[Math.cos(a),0,Math.sin(a)],[0,1,0],[-Math.sin(a),0,Math.cos(a)]];
const rz=a=>[[Math.cos(a),-Math.sin(a),0],[Math.sin(a),Math.cos(a),0],[0,0,1]];
const finite=(x)=>Number.isFinite(x);
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const jointNames=['turret','boom','stick','bucket'];
export const neutral=()=>Object.fromEntries(jointNames.map(k=>[k,0]));
export const transformPoint=(t,p)=>add(t.p,mv(t.R,p));
function compose(t,p,R=identity()){return {p:transformPoint(t,p),R:mmul(t.R,R)};}
export function buildTransforms(cfg,q=neutral()){
  for(const k of jointNames) if(!finite(q[k]))throw new Error(`Ángulo inválido: ${k}`);
  const t={armo_root:{p:[0,0,0],R:identity()}};
  t.chassis=compose(t.armo_root,[0,0,0]);
  const spacing=cfg.track.centerSpacingMm*.001;
  t.track_left=compose(t.chassis,[0,0,-spacing/2]);t.track_right=compose(t.chassis,[0,0,spacing/2]);
  for(const j of cfg.joints){const R=j.node==='turret'?ry(q[j.node]):rz(q[j.node]);t[j.node]=compose(t[j.parent],mm(j.originMm),R);}
  t.body=compose(t.turret,[0,0,0]);t.cabin=compose(t.turret,mm([4,5,-11]));
  t.bucket_linkage=compose(t.stick,mm([25,-38,0])); // rocker en reposo; acoplamiento aún no medido.
  return t;
}
// Sin carrera ni ángulos verificados no se autoriza animación del cucharón.
export function boundPose(cfg,requested){
  const q=neutral();
  for(const j of cfg.joints){
    const a=requested[j.node]??0;if(!finite(a))throw new Error(`Ángulo inválido: ${j.node}`);
    const limits=j.limitsRad;
    if(!limits){if(Math.abs(a)>1e-12)throw new Error(`Articulación sin límites validados: ${j.node}`);continue;}
    if(!Array.isArray(limits)||limits.length!==2||!limits.every(finite)||limits[0]>limits[1])throw new Error('Límites inválidos');
    q[j.node]=clamp(a,...limits);
  }
  if(Math.abs(q.bucket)>1e-12)throw new Error('Acoplamiento de cucharón no validado');
  return q;
}
// Devuelve segmento de cilindro de longitud constante y tramo expuesto del vástago.
// No prueba una carrera mecánica real: se necesita un intervalo calibrado para la autorización.
export function pistonSegments(cfg,t){
  return cfg.pistons.map(p=>{
    const A=transformPoint(t[p.a.node],mm(p.a.mm)),B=transformPoint(t[p.b.node],mm(p.b.mm));
    const v=sub(B,A),length=norm(v),barrel=p.poseLengthMm*.001*p.bodyFraction;
    if(!finite(length)||length<=barrel)throw new Error(`Pistón fuera del dominio geométrico: ${p.name}`);
    const axis=mul(v,1/length),end=add(A,mul(axis,barrel));
    return {name:p.name,a:A,b:B,axis,length,barrelLength:barrel,exposedLength:length-barrel,cylinder:[A,end],rodExposed:[end,B],strokeVerified:false};
  });
}
function aabb(t,b){const p=[];for(const x of [b[0][0],b[1][0]])for(const y of [b[0][1],b[1][1]])for(const z of [b[0][2],b[1][2]])p.push(transformPoint(t,mm([x,y,z])));return [0,1,2].map(i=>[Math.min(...p.map(v=>v[i])),Math.max(...p.map(v=>v[i]))]);}
// Filtro conservador: cajas envolventes de piezas primarias; no sustituye un barrido de mallas.
// Los contactos intencionados entre articulaciones vecinas quedan excluidos.
export function clearance(cfg,t){
  const b=Object.fromEntries(Object.entries(cfg.partBoundsMm).map(([n,v])=>[n,aabb(t[n],v)]));
  const alerts=[]; const eps=1e-7;
  for(const n of ['boom','stick','bucket','body','cabin','turret'])if(b[n][1][0]<-eps)alerts.push({type:'ground',part:n});
  for(const a of ['boom','stick','bucket'])for(const c of ['body','cabin','chassis','track_left','track_right']){
    if(b[a].every(([lo,hi],i)=>Math.min(hi,b[c][i][1])-Math.max(lo,b[c][i][0])>eps))alerts.push({type:'possible_overlap',parts:[a,c]});
  }
  return {alerts,groundClearanceM:b.bucket[1][0],scope:'AABB conservadoras; no incluye enlaces ni pistones'};
}
export function safePose(cfg,requested){const q=boundPose(cfg,requested);const transforms=buildTransforms(cfg,q);const result=clearance(cfg,transforms);if(result.alerts.length)throw new Error('Posible colisión: '+JSON.stringify(result.alerts));return {q,transforms,pistons:pistonSegments(cfg,transforms),clearance:result};}
// Integración diferencial exacta en arco, sin Euler acumulativo. +X frente, +Z derecha.
// yaw positivo gira el frente hacia -Z; rueda derecha más rápida -> giro a la izquierda.
export function differentialStep(pose,vL,vR,spacing,dt,maxDt){
  if(![pose.x,pose.z,pose.yaw,vL,vR,spacing,dt,maxDt].every(finite)||spacing<=0||dt<0||maxDt<=0)throw new Error('Parámetros inválidos');
  const h=Math.min(dt,maxDt),v=(vL+vR)/2,w=(vR-vL)/spacing,d=w*h;
  const half=d/2,sinc=Math.abs(half)<1e-8?1-half*half/6:Math.sin(half)/half;
  const dist=v*h*sinc,mid=pose.yaw+half;
  const yaw=Math.atan2(Math.sin(pose.yaw+d),Math.cos(pose.yaw+d));
  return {x:pose.x+dist*Math.cos(mid),z:pose.z-dist*Math.sin(mid),yaw,leftDistance:vL*h,rightDistance:vR*h,dtUsed:h};
}
// Fase de cada oruga se calcula por distancia sobre el circuito y no por acumulación de posiciones de tacos.
export function treadPose(distance,cfg){
  const r=cfg.track.nominalPathRadiusMm*.001,l=cfg.track.straightLengthMm*.001,arc=Math.PI*r,total=2*l+2*arc;
  if(!finite(distance)||!finite(total)||r<=0||l<=0)throw new Error('Trayectoria inválida');
  let s=((distance%total)+total)%total; const y0=.011;
  if(s<l)return {x:-l/2+s,y:y0+r,angle:0};s-=l;
  if(s<arc){const t=Math.PI/2-s/r;return {x:l/2+r*Math.cos(t),y:y0+r*Math.sin(t),angle:t-Math.PI/2};}s-=arc;
  if(s<l)return {x:l/2-s,y:y0-r,angle:Math.PI};
  const t=-Math.PI/2-(s-l)/r;return {x:-l/2+r*Math.cos(t),y:y0+r*Math.sin(t),angle:t-Math.PI/2};
}
