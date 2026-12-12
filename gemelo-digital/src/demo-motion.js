import {buildTransforms,pistonSegments,transformPoint} from './kinematics.js';
export const DEG=Math.PI/180;
export const DEMO_TURRET_LIMIT=155*DEG;
export const DEMO_TURRET_SPEED=110*DEG;
export const DEMO_ARM_SPEED=1.2;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// Relative to the original neutral pose, purely virtual (not calibrated).
export function demoArmPose(phase,turret=0){return {turret,boom:(phase>=0?2*phase:-15*phase)*DEG,stick:(phase>=0?80*phase:44*phase)*DEG,bucket:0};}
// Ángulo interior en el codo (entre los vectores hacia la base y la pala).
export function elbowAngleDeg(cfg,q){
 const t=buildTransforms(cfg,q),a=t.boom.p.map((v,i)=>v-t.stick.p[i]),b=t.bucket.p.map((v,i)=>v-t.stick.p[i]);
 return Math.acos(clamp(a.reduce((sum,v,i)=>sum+v*b[i],0)/(Math.hypot(...a)*Math.hypot(...b)),-1,1))/DEG;
}
const moving=['boom','stick','bucket'], fixed=['body','cabin','chassis','track_left','track_right'];
const bounds=points=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const p of points)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i]);}return {lo,hi};};
const overlaps=(a,b)=>a.lo.every((v,i)=>Math.min(a.hi[i],b.hi[i])-Math.max(v,b.lo[i])>1e-7);
export function demoClearance(cfg,meshes,q){
 const t=buildTransforms(cfg,q); const c=Math.cos(q.turret),s=Math.sin(q.turret);const inv=p=>[c*p[0]-s*p[2],p[1]-.023,s*p[0]+c*p[2]];
 const data={};let ground=Infinity;
 for(const part of [...moving,...fixed]){data[part]=meshes[part].map(m=>{const w=m.vertices.map(v=>transformPoint(t[part],v));const box=bounds(w);if(moving.includes(part))ground=Math.min(ground,box.lo[1]);return {world:box,local:bounds(w.map(inv))};});}
 if(ground < -1e-7)return {ok:false,reason:'Suelo',ground};
 for(const a of moving)for(const b of fixed)for(const u of data[a])for(const v of data[b]){const frame=b==='body'||b==='cabin'?'local':'world';if(overlaps(u[frame],v[frame]))return {ok:false,reason:`Posible contacto ${a}/${b}`,ground};}
 try{pistonSegments(cfg,t);}catch(e){return {ok:false,reason:e.message,ground};}return {ok:true,ground};
}
export function checkDemoTransition(cfg,meshes,from,to){
 if(![from,to].every(q=>['turret','boom','stick','bucket'].every(k=>Number.isFinite(q[k]))&&q.bucket===0&&Math.abs(q.turret)<=DEMO_TURRET_LIMIT+1e-9))return {ok:false,reason:'Pose virtual inválida'};
 const keys=['turret','boom','stick','bucket'];const count=Math.max(1,Math.ceil(Math.max(...keys.map(k=>Math.abs(to[k]-from[k])))/(2*DEG)));
 for(let i=1;i<=count;i++){const q=Object.fromEntries(keys.map(k=>[k,from[k]+(to[k]-from[k])*i/count]));const result=demoClearance(cfg,meshes,q);if(!result.ok)return result;}
 return {ok:true};
}
