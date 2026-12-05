"use strict";
/* ARMO V20 - borrador. No habilitar ni publicar hasta validar extremo a extremo. */
(function () {
  const HABILITADO = false;
  const STOP_HABILITADO = true; // STAGING: no efectuar peticiones reales.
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
  // Adaptador de transporte: no existe una ruta alternativa para movimientos.
  function crearTransporte({habilitado, stopHabilitado = habilitado, fetchFn, base, timeout = 900}) {
    return async (sesion, ruta, datos) => {
      const esStop = ruta === 'ejecutar-comando';
      if (!(esStop ? stopHabilitado : habilitado)) throw Error('Canal deshabilitado');
      if (sesion?.id !== 1 || typeof sesion.token !== 'string' || !sesion.token ||
          !['control-continuo/permiso-inicio','control-continuo/iniciar','control-continuo/renovar','ejecutar-comando'].includes(ruta) ||
          (esStop && (datos?.codigo_comando !== 13 || datos?.duracion_ms !== 1))) throw Error('Solicitud no permitida');
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), esStop ? 4500 : timeout);
      try {
        const r = await fetchFn(`${base}/usuario/vehiculos/1/${ruta}`, {
          method:'POST', headers:{Authorization:`Bearer ${sesion.token}`, 'Content-Type':'application/json'},
          body:JSON.stringify(datos), cache:'no-store', credentials:'omit', redirect:'error',
          signal:abort.signal, keepalive:ruta === 'ejecutar-comando'
        });
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        return await r.json();
      } finally { clearTimeout(timer); }
    };
  }
  function conectarEventos({botones, stops, ventana, documento, selector, salir, control, sesion, disponible}) {
    let gesto = null;
    function detener(explicito = false) {
      const anterior = gesto;
      gesto = null;
      if (explicito === true) void control.detenerIndependiente(sesion());
      else control.soltar();
      if (anterior?.tipo === 'puntero') {
        try { anterior.boton.releasePointerCapture(anterior.id); } catch {}
      }
    }
    for (const boton of botones) {
      boton.style.touchAction = 'none';
      boton.addEventListener('contextmenu', e => { e.preventDefault(); detener(); });
      boton.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (gesto || e.isPrimary === false || e.button !== 0 || !disponible(boton)) return;
        try { boton.setPointerCapture(e.pointerId); } catch { return; }
        gesto = {tipo:'puntero',id:e.pointerId,boton};
        if (!control.presionar(sesion(), Number(boton.dataset.v20))) detener();
      });
      boton.addEventListener('lostpointercapture', e => {
        if (gesto?.tipo === 'puntero' && gesto.id === e.pointerId) detener();
      });
      boton.addEventListener('keydown', e => {
        if (![' ','Enter'].includes(e.key)) return;
        e.preventDefault();
        if (e.repeat || gesto || !disponible(boton)) return;
        gesto = {tipo:'tecla',id:e.key,boton};
        if (!control.presionar(sesion(), Number(boton.dataset.v20))) detener();
      });
      boton.addEventListener('blur', detener);
      boton.addEventListener('click', e => e.preventDefault());
    }
    for (const evento of ['pointerup','pointercancel']) ventana.addEventListener(evento, e => {
      if (gesto?.tipo === 'puntero' && gesto.id === e.pointerId) detener();
    }, true);
    ventana.addEventListener('keyup', e => { if (gesto?.tipo === 'tecla' && gesto.id === e.key) detener(); }, true);
    for (const evento of ['blur','pagehide','offline']) ventana.addEventListener(evento, detener);
    documento.addEventListener('visibilitychange', () => { if (documento.hidden) detener(); });
    selector.addEventListener('change', detener, true);
    salir?.addEventListener('click', detener, true);
    for (const b of stops) b.addEventListener('click', () => detener(true));
    return detener;
  }
  if (typeof module === 'object' && module.exports) { module.exports = {crearControl, HABILITADO, STOP_HABILITADO, crearTransporte, conectarEventos}; return; }
  const panel = document.getElementById('panelVehiculos');
  const selector = document.getElementById('selectorVehiculo');
  if (!panel || !selector) return;
  const seccion = document.createElement('section');
  seccion.id = 'panelControlV20'; seccion.className = 'vehiculo';
  seccion.innerHTML = `<h2>CONTROL CONTINUO — V20</h2><p id="estadoV20" role="status">Solo DETENER habilitado; movimientos V20 deshabilitados.</p>
    <div style="display:flex;flex-wrap:wrap;gap:16px">
    <div><h3>Vehiculo</h3><div style="display:grid;grid-template-columns:repeat(3, minmax(64px,1fr));gap:6px">
    <span></span><button type="button" data-v20="1" disabled>Avanzar</button><span></span>
    <button type="button" data-v20="11" disabled>Izquierda</button><button type="button" data-v20-stop disabled>DETENER</button><button type="button" data-v20="12" disabled>Derecha</button>
    <span></span><button type="button" data-v20="2" disabled>Retroceder</button><span></span></div></div>
    <div><h3>Excavadora</h3><div style="display:grid;grid-template-columns:repeat(3, minmax(64px,1fr));gap:6px">
    <span></span><button type="button" data-v20="9" disabled>Excavar</button><span></span>
    <button type="button" data-v20="3" disabled>Plataforma izq.</button><button type="button" data-v20-stop disabled>DETENER</button><button type="button" data-v20="4" disabled>Plataforma der.</button>
    <span></span><button type="button" data-v20="10" disabled>Descargar</button><span></span></div></div></div>`;
  panel.appendChild(seccion);
  const estado = seccion.querySelector('#estadoV20');
  const botones = [...seccion.querySelectorAll('[data-v20]')];
  const stops = [...seccion.querySelectorAll('[data-v20-stop]')];
  const base = 'https://vehiculo-iot.duckdns.org/v43';
  function sesion() {
    const token = typeof tokenComprador === 'string' ? tokenComprador : null;
    return {id:Number(selector.value),token};
  }
  function sesionVigente(s) {
    const actual = sesion();
    return HABILITADO && !document.hidden && !panel.classList.contains('oculto') &&
      s.id === 1 && s.id === actual.id && !!s.token && s.token === actual.token;
  }
  const control = crearControl({pedir:crearTransporte({habilitado:HABILITADO,stopHabilitado:STOP_HABILITADO,fetchFn:fetch.bind(window),base}),
    sesionVigente,nuevoId:()=>crypto.randomUUID(),avisar:msg=>{estado.textContent=msg;}});
  // La disponibilidad del servidor todavia no se conecta: defensa adicional fija.
  const servidorVerificado = false;
  const detener = conectarEventos({botones,stops,ventana:window,documento:document,selector,
    salir:document.getElementById('btnSalir'),control,sesion,
    disponible:b=>HABILITADO && servidorVerificado && !b.disabled && sesionVigente(sesion())});
  const revisar = () => { if (!sesionVigente(sesion())) detener(); control.revisar(); };
  new MutationObserver(revisar).observe(panel,{attributes:true,attributeFilter:['class']});
  new MutationObserver(revisar).observe(selector,{childList:true});
  // No habilitar botones, consultas de disponibilidad ni publicacion en este borrador.
  for (const b of botones) b.disabled = true;
  const actualizarStop = () => {
    const s = sesion();
    for (const b of stops) b.disabled = !STOP_HABILITADO || s.id !== 1 || !s.token || panel.classList.contains('oculto');
  };
  actualizarStop();
  selector.addEventListener('change', actualizarStop);
  new MutationObserver(actualizarStop).observe(panel,{attributes:true,attributeFilter:['class']});
  new MutationObserver(actualizarStop).observe(selector,{childList:true});
})();
