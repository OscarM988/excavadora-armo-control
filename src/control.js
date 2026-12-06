// Una escritura manual ordinaria en vuelo, una intención pendiente de dirección.
export class Control {
  constructor(send, allowed, report, update) {
    Object.assign(this,{send,allowed,report,update});
    this.pending=null; this.next=null; this.stopping=null; this.uncertain=false;
  }
  async command(cmd, direction=false) {
    if (!this.allowed() || this.stopping || this.uncertain) return;
    if (this.pending) {
      if (direction) this.next=cmd;
      return;
    }
    this.report('Enviando · '+cmd.nombre);
    const operation=Promise.resolve().then(()=>this.send(cmd));
    this.pending=operation;
    this.update();
    try {
      await operation;
      if(!this.stopping) this.report('Aceptado por la API · '+cmd.nombre);
    } catch(error) {
      this.uncertain=true;
      this.next=null;
      this.report(error.message+' Control manual bloqueado. Solicita DETENER.');
    } finally {
      this.pending=null;
      const next=this.next;
      this.next=null;
      this.update();
      if(next && !this.stopping && !this.uncertain) void this.command(next,true);
    }
  }
  stop(cmd) {
    this.next=null;
    if(this.stopping) return this.stopping;
    const previous=this.pending;
    this.report('Enviando DETENER');
    this.stopping=Promise.resolve().then(async()=>{
      // Enviar de inmediato. Si otra escritura estaba en vuelo, reafirmar tras resolverla.
      let firstError;
      try { await this.send(cmd); } catch(e) { firstError=e; }
      if(previous) {
        await previous.catch(()=>{});
        await this.send(cmd);
      } else if(firstError) throw firstError;
      this.report(this.uncertain?'DETENER registrado. Una orden anterior quedó sin verificar.':'DETENER registrado por la API.');
    }).catch(error=>{
      this.uncertain=true;
      this.report('DETENER sin confirmar. '+error.message);
    }).finally(()=>{this.stopping=null;this.update();});
    this.update();
    return this.stopping;
  }
}
