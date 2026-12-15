import {CONFIG,COMMANDS} from './config.js';
export class Controller{
 constructor(report){this.report=report;this.stop('Inicio');}
 stop(reason='DETENER'){const changed=this.held||this.active!==13||this.reason!==reason;this.held=false;this.active=13;this.candidate=13;this.since=0;this.until=0;this.needNeutral=true;this.reason=reason;if(changed)this.report(13,reason);}
 hold(neutral,t){if(!neutral)return false;this.held=true;this.needNeutral=false;this.candidate=13;this.since=t;this.active=13;return true;}
 clear(reason,t){if(this.active!==13)this.report(13,reason);this.active=13;this.candidate=13;this.since=t;this.until=0;}
 pulse(code,t){if(!this.held||this.needNeutral||this.active!==13||!COMMANDS[code]||code===13)return false;this.active=code;this.until=t+CONFIG.pulse;this.needNeutral=true;this.report(code,'Pulso local');return true;}
 update(g,t){if(!this.held)return;if(!g.valid){this.stop('Datos inválidos');return;}if(g.conflict){this.clear('Conflicto',t);this.needNeutral=true;return;}if(g.neutral){this.clear('Neutral',t);this.needNeutral=false;return;}if(this.needNeutral)return;if(this.active!==13&&this.active!==g.code){this.clear('Cambio de gesto',t);this.needNeutral=true;return;}if(g.code!==this.candidate){this.candidate=g.code;this.since=t;}else if(t-this.since>=CONFIG.stable)this.pulse(g.code,t);}
 tick(t){if(this.active!==13&&t>=this.until)this.clear('Pulso local terminado',t);}
}
