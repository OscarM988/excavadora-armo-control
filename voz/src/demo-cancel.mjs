import {validateDemoProposal} from './demo-intent.mjs';

// A ticket is bound to one local run and one session, not just a DEMO ID.
export class DemoCancelGate {
 constructor({target,now=()=>performance.now(),ttl=10000,cancel}){Object.assign(this,{target,now,ttl,cancel});this.ticket=null;this.proposal=null;}
 clear(){this.ticket=null;this.proposal=null;}
 begin(){this.clear();const t=this.target();if(!t||!t.session||!['virtual','bank'].includes(t.kind)||t.run==null)return null;return this.ticket=Object.freeze({...t});}
 valid(ticket){const t=this.target();return !!(ticket&&ticket===this.ticket&&t&&t.kind===ticket.kind&&t.run===ticket.run&&t.session===ticket.session);}
 offer(ticket,raw){if(!this.valid(ticket))return false;this.proposal=null;const p=validateDemoProposal(raw);if(!p.valido||p.accion!=='cancelar')return false;this.proposal={ticket,until:this.now()+this.ttl};return true;}
 ready(){return !!(this.proposal&&this.valid(this.proposal.ticket)&&this.now()<this.proposal.until);}
 confirm(){if(!this.ready()){this.clear();return false;}const t=this.proposal.ticket;this.clear();this.cancel(t);return true;}
}
