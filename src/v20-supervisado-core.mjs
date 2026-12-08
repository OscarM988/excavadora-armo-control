// Extraído sin cambios funcionales de assets/js/comprador-control-v20.js (blob 4d7f81a1102da145ec965612e2b04b893e1c8d5f).
// Solo staging: sin adaptador de red ni conexión a la consola publicada.
  const MOVIMIENTOS = new Set([1, 2, 3, 4, 9, 10, 11, 12]);
  const HEX = /^[a-f0-9]{32}$/;
  function crearControl({ pedir, sesionVigente, nuevoId, avisar = () => {},
    reloj = () => performance.now(), programar = setTimeout, cancelar = clearTimeout }) {
    let actual = null, fallo = false, paradasIndependientes = 0;
    function emitir(texto) { avisar(texto); }
    function finalizar(c) {
      if (actual === c && c.cerrando && !c.enVuelo && c.paradas === 0) {
        actual = null;
        emitir(fallo ? 'STOP no confirmado. Inspeccionar vehiculo.' : 'Parada logica solicitada y confirmada por firmware.');
      }
    }
    async function stop(c) {
      c.paradas++;
      try {
        const r = await pedir(c.sesion, 'ejecutar-comando', {codigo_comando: 13, duracion_ms: 1});
        if (r?.acuse_esp8266 !== true || r?.confirmacion_fisica !== false ||
            r?.resultado?.salidas_ordenadas_apagadas !== true || r?.resultado?.codigo !== 13) throw Error('STOP sin ACK valido');
        return true;
      } catch { fallo = true; emitir('STOP no confirmado. Corte electrico e inspeccion.'); return false; }
      finally { c.paradas--; finalizar(c); }
    }
    function soltar() {
      const c = actual;
      if (!c || c.cerrando) return;
      c.cerrando = true;
      cancelar(c.timer);
      void stop(c); // nunca espera la respuesta de inicio/renovacion
    }
    async function detenerIndependiente(sesion) {
      // Un STOP activo utiliza la credencial capturada incluso si cambio la sesion.
      if (actual) {
        const c = actual;
        if (!c.cerrando) {
          c.cerrando = true;
          cancelar(c.timer);
        }
        return await stop(c);
      }
      if (sesion?.id !== 1 || typeof sesion.token !== 'string' || !sesion.token) {
        emitir('STOP sin sesion autorizada. Utilizar corte electrico si es necesario.');
        return false;
      }
      if (paradasIndependientes) return false;
      paradasIndependientes++;
      const c = {sesion:{...sesion}, paradas:0};
      try {
        const ok = await stop(c);
        if (ok) emitir(fallo ? 'STOP logico confirmado; fallo anterior requiere inspeccion.' :
          'STOP logico confirmado; parada fisica sin confirmar.');
        return ok;
      } finally { paradasIndependientes--; }
    }
    function verificar(r, c, secuencia) {
      if (!r || typeof r.identificador !== 'string' || !HEX.test(r.identificador) ||
          (c.identificador && c.identificador !== r.identificador) || r.secuencia !== secuencia ||
          r.confirmacion_fisica !== false || r.resultado?.acuse_esp8266 !== true ||
          r.resultado?.publicado !== true || r.resultado?.confirmacion_fisica !== false ||
          r.resultado?.id_vehiculo !== c.sesion.id || r.resultado?.codigo !== c.codigo ||
          r.resultado?.identificador !== r.identificador || r.resultado?.secuencia !== secuencia ||
          typeof r.resultado?.generacion !== 'string' || !HEX.test(r.resultado.generacion) ||
          (c.generacion && c.generacion !== r.resultado.generacion)) throw Error('ACK V20 invalido');
      c.identificador = r.identificador;
      c.generacion = r.resultado.generacion;
    }
    async function enviar(c, inicio) {
      if (actual !== c || c.cerrando) return;
      if (!sesionVigente(c.sesion) || (!inicio && reloj() - c.ultimoEnvio >= 450)) { soltar(); return; }
      c.enVuelo = true;
      c.ultimoEnvio = reloj();
      const secuencia = inicio ? 0 : c.secuencia + 1;
      try {
        let ticket;
        if (inicio) {
          const previo = await pedir(c.sesion, 'control-continuo/permiso-inicio',
            {codigo_comando:c.codigo,id_pulsacion:c.idPulsacion});
          if (c.cerrando || actual !== c) return;
          if (!sesionVigente(c.sesion) || reloj() - c.ultimoEnvio >= 450 ||
              typeof previo?.ticket_inicio !== 'string' || !HEX.test(previo.ticket_inicio) || previo.id_pulsacion !== c.idPulsacion ||
              previo.codigo_comando !== c.codigo || previo.vigencia_ms !== 600 ||
              previo.confirmacion_fisica !== false) throw Error('Permiso previo invalido o tardio');
          ticket = previo.ticket_inicio;
        }
        const r = await pedir(c.sesion, inicio ? 'control-continuo/iniciar' : 'control-continuo/renovar',
          inicio ? {codigo_comando:c.codigo, id_pulsacion:c.idPulsacion, ticket_inicio:ticket} :
            {codigo_comando:c.codigo, identificador:c.identificador, secuencia});
        verificar(r,c,secuencia);
        c.secuencia = secuencia;
        if (c.cerrando) return;
        if (!sesionVigente(c.sesion) || reloj() - c.ultimoEnvio >= 450) { soltar(); return; }
        emitir('Orden recibida por firmware; movimiento fisico sin confirmar.');
        c.timer = programar(() => { void enviar(c,false); }, Math.max(0, 200 - (reloj() - c.ultimoEnvio)));
      } catch { soltar(); }
      finally {
        c.enVuelo = false;
        // Un inicio/renovacion en vuelo pudo llegar despues del primer STOP.
        // No permitir un nuevo gesto hasta intentar otro STOP.
        if (c.cerrando) void stop(c);
        finalizar(c);
      }
    }
    function presionar(sesion, codigo) {
      if (actual || fallo || paradasIndependientes || !MOVIMIENTOS.has(codigo) || sesion?.id !== 1 || !sesionVigente(sesion)) return false;
      const idPulsacion = nuevoId();
      if (typeof idPulsacion !== 'string' || !/^[a-f0-9-]{32,36}$/.test(idPulsacion)) return false;
      actual = {sesion:{...sesion}, codigo, idPulsacion, identificador:null, generacion:null,
        secuencia:0, enVuelo:false, cerrando:false, paradas:0, timer:null, ultimoEnvio:0};
      void enviar(actual,true);
      return true;
    }
    function revisar() { if (actual && !sesionVigente(actual.sesion)) soltar(); }
    return {presionar, soltar, detenerIndependiente, revisar, estado: () => fallo ? 'FALLO' : paradasIndependientes ? 'PARANDO' : actual ? (actual.cerrando ? 'PARANDO' : 'ACTIVO') : 'INACTIVO'};
  }

export {crearControl};
