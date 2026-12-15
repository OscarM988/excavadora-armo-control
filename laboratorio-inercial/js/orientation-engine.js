const rad=Math.PI/180,deg=180/Math.PI;
export const wrap=a=>((a+180)%360+360)%360-180;
export const finite=(...v)=>v.every(Number.isFinite);
export function worldVertical(o,a){if(!o||!a||!finite(o.beta,o.gamma,a.x,a.y,a.z))return null;const b=o.beta*rad,g=o.gamma*rad;return -Math.cos(b)*Math.sin(g)*a.x+Math.sin(b)*a.y+Math.cos(b)*Math.cos(g)*a.z;}
export function screenAngles(o,screen=0){if(!o||!finite(o.alpha,o.beta,o.gamma,screen))return null;const b=o.beta*rad,g=o.gamma*rad,t=screen*rad;const x=-Math.cos(b)*Math.sin(g),y=Math.sin(b),z=Math.cos(b)*Math.cos(g);if(z<0.5)return null;const sx=x*Math.cos(t)+y*Math.sin(t),sy=-x*Math.sin(t)+y*Math.cos(t);return {alpha:wrap(o.alpha-screen),beta:Math.atan2(sy,z)*deg,gamma:Math.atan2(-sx,z)*deg};}
export class OrientationEngine{
 constructor(){this.reset();}
 reset(){this.neutral=null;this.filtered=null;}
 calibrate(o){if(!o||!finite(o.alpha,o.beta,o.gamma))return false;this.neutral={...o};this.filtered={...o};return true;}
 read(o,tilt=10,yaw=15){if(!o||!this.neutral)return {code:13,valid:false,neutral:false};const f=this.filtered;for(const k of ['alpha','beta','gamma'])f[k]=wrap(f[k]+.35*wrap(o[k]-f[k]));const d={alpha:wrap(f.alpha-this.neutral.alpha),beta:wrap(f.beta-this.neutral.beta),gamma:wrap(f.gamma-this.neutral.gamma)};const candidates=[];if(Math.abs(d.beta)>=tilt)candidates.push(d.beta>0?1:2);if(Math.abs(d.gamma)>=tilt)candidates.push(d.gamma>0?12:11);if(Math.abs(d.alpha)>=yaw)candidates.push(d.alpha>0?4:3);return {code:candidates.length===1?candidates[0]:13,valid:true,neutral:candidates.length===0,conflict:candidates.length>1,delta:d};}
}
