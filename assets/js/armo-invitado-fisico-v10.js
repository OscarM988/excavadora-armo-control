"use strict";
/* EXCAVADORA-ARMO 4.3 · Exhibición física con autorizacion de un solo uso.
 * Se superpone al control original SOLO cuando existe una sesion fisica validada.
 * No altera el control virtual mientras la API no habilite exhibicion fisica.
 * Pulsos discretos maximo 500 ms; el backend envia DETENER y el firmware
 * necesita watchdog independiente (<=900 ms).
 */
(() => {
  const API = 'https://vehiculo-iot.duckdns.org/v43';
  const compartido = window.ARMOControlUnico43;
  // Sin modulo comun no se habilita la sesion fisica; la demo virtual sigue aislada.
  if (!compartido) return;
  const CODIGOS = compartido.codigos;
  let token = null;
  let caduca = 0;
  let codigosPermitidos = new Set();
  let pendiente = Promise.resolve();
  let generacionParada = 0;
  let puntero = null;
  let zonaActiva = null;
  let ultimoCodigo = 0;
  let ultimoEnvio = 0;
  let timer = null;

  const caja = document.createElement('section');
  caja.id = 'armo-exhibicion-fisica-v10';
  caja.setAttribute('aria-label', 'Exhibicion fisica segura');
  caja.innerHTML = `
    <div class="armo-exhibicion-cabecera"><strong>EXHIBICIÓN FÍSICA · ACCESO SUPERVISADO</strong><span id="armo-ex-v10-reloj" aria-live="polite">Sin sesión</span></div>
    <p>Solo para una unidad autorizada por Administración. Cada movimiento es un pulso breve y el servidor envía DETENER. No utilices el vehículo si hay personas cerca de las partes móviles.</p>
    <div class="armo-exhibicion-acceso">
      <label for="armo-ex-v10-codigo">Código de autorización temporal</label>
      <input id="armo-ex-v10-codigo" maxlength="64" inputmode="text" autocomplete="off" spellcheck="false" placeholder="Código entregado presencialmente" />
      <button id="armo-ex-v10-activar" type="button">ACTIVAR PRUEBA FÍSICA</button>
      <button id="armo-ex-v10-finalizar" type="button" disabled>FINALIZAR Y DETENER</button>
    </div>
    <p id="armo-ex-v10-estado" role="status">La demostración física está bloqueada hasta recibir autorización. La DEMO virtual sigue disponible.</p>`;
  const barra = document.getElementById('armo-invitado-barra');
  if (barra) barra.insertAdjacentElement('afterend', caja);
  else document.body.prepend(caja);
  const $ = id => document.getElementById(id);
  const estado = $('armo-ex-v10-estado');
  const activar = $('armo-ex-v10-activar');
  const finalizar = $('armo-ex-v10-finalizar');
  const codigo = $('armo-ex-v10-codigo');
  const reloj = $('armo-ex-v10-reloj');
  const botonDetenerFisico = $('btnDetener');
  const activo = () => Boolean(token && Date.now() < caduca);
  function aviso(s) { estado.textContent = s; }

  async function api(path, payload, sesion) {
    const headers = {'Content-Type':'application/json', 'Accept':'application/json'};
    if (sesion) headers.Authorization = `Bearer ${sesion}`;
    const r = await fetch(API+path, {
      method: 'POST', headers, cache:'no-store',
      body:JSON.stringify(payload ?? {})
    });
    const d = await r.json().catch(()=>({}));
    if (!r.ok) throw Error(typeof d.detail==='string' ? d.detail : `HTTP ${r.status}`);
    return d;
  }

  function bloquear(razon) {
    token=null; caduca=0; puntero=null; zonaActiva=null; ultimoCodigo=0;
    codigosPermitidos.clear();
    finalizar.disabled=true; activar.disabled=false; codigo.disabled=false;
    habilitarExtrasFisicosV11(false);
    if (botonDetenerFisico) botonDetenerFisico.disabled = true;
    if (timer) { clearInterval(timer); timer=null; }
    reloj.textContent='Sin sesión';
    if (razon) aviso(razon);
    anunciarEstadoFisicoV15();
  }



  async function detener(t) {
    if (!t) return false;

    try {
      const respuesta = await api(
        '/invitado/exhibicion/sesiones/comandos',
        {codigo_comando: 13, duracion_ms: 1},
        t
      );

      if (!respuesta || respuesta.publicado !== true) {
        throw new Error('DETENER no confirmado por la API');
      }

      // Esperar el bloqueo de 1 segundo del backend.
      await new Promise(resolve => setTimeout(resolve, 1100));

      return true;

    } catch (error) {
      // Cancelar movimientos que todavia esperen en la cola.
      generacionParada++;

      // Impedir nuevas ordenes con la sesion actual.
      bloquear(
        'ALERTA: no se confirmo DETENER remoto. ' +
        'Control bloqueado. Verifica la parada fisica.'
      );

      return false;
    }
  }

  async function cerrar() {
    const t=token; bloquear('Finalizando demostración física...');
    if (!t) return;
    try { await api('/invitado/exhibicion/sesiones/finalizar', {}, t); aviso('Sesión finalizada; DETENER solicitado al vehículo.'); }
    catch (_) { await detener(t); aviso('La sesión fue cerrada localmente; el firmware debe detener por seguridad.'); }
  }

  activar.addEventListener('click', async () => {
    if (activo()) return;
    activar.disabled=true;
    try {
      const d=await api('/invitado/exhibicion/sesiones', {codigo_autorizacion:codigo.value.trim()});
      if (!d.control_fisico || !d.token_sesion) throw Error('El servidor no autorizó control físico');
      // El servidor define permisos de sesion; nunca habilitar DEMO por una lista fija del cliente.
      const recibidos=Array.isArray(d.comandos_permitidos) ? d.comandos_permitidos : [];
      const permitidos=new Set(recibidos.map(Number).filter(n => Number.isInteger(n) && n > 0));
      if (!permitidos.has(13)) {
        // Fail closed: revocar inmediatamente cualquier token sin DETENER autorizado.
        try { await api('/invitado/exhibicion/sesiones/finalizar', {}, d.token_sesion); } catch (_) {}
        throw Error('Sesion sin permiso DETENER (13); control fisico bloqueado');
      }
      codigosPermitidos=permitidos;
      token=d.token_sesion; caduca=Date.now()+Math.min(60,Number(d.duracion_segundos)||60)*1000;
      codigo.value=''; codigo.disabled=true; finalizar.disabled=false;
      habilitarExtrasFisicosV11(true);
      if (botonDetenerFisico) botonDetenerFisico.disabled = false;
      anunciarEstadoFisicoV15();
      aviso(`Unidad ${d.id_vehiculo} autorizada. Usa los joysticks del panel; pulsos de hasta 500 ms. DETENER siempre prioritario.`);
      timer=setInterval(()=>{
        const seg=Math.max(0,Math.ceil((caduca-Date.now())/1000));
        reloj.textContent = `${seg} s restantes`;
        if (!seg) { const t=token; bloquear('Tiempo agotado. El backend y el firmware detienen la unidad.'); detener(t); }
      },200);
    } catch(e) { aviso(`Exhibición física no disponible: ${e.message}`); activar.disabled=false; }
  });
  finalizar.addEventListener('click', cerrar);

  // EXHIBICION FISICA V11: funciones especiales autorizadas.
  const botonesExtrasFisicosV11 = Array.from(
    document.querySelectorAll('.extras-mini-grid .btn-extra-mini')
  );
  const codigosExtrasFisicosV11 = [5, 6, 7];
  const nombresExtrasFisicosV11 = ['Musica', 'Velocidad', 'Luces'];

  function habilitarExtrasFisicosV11(habilitar) {
    botonesExtrasFisicosV11.slice(0, 3).forEach(b => {
      b.disabled = !habilitar;
    });
  }

  // El controlador virtual tambien modifica disabled.
  // Durante la sesion fisica se conserva la habilitacion.
  for (const b of botonesExtrasFisicosV11.slice(0, 3)) {
    new MutationObserver(() => {
      if (activo() && b.disabled) b.disabled = false;
    }).observe(b, {
      attributes: true,
      attributeFilter: ['disabled']
    });
  }

  document.addEventListener('click', e => {
    if (!activo() || !(e.target instanceof Element)) return;

    const boton = e.target.closest(
      '.extras-mini-grid .btn-extra-mini'
    );
    if (!boton) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    const indice = botonesExtrasFisicosV11.indexOf(boton);
    const codigoExtra = codigosExtrasFisicosV11[indice];

    // DEMO fisica todavia no autorizada.
    if (!codigoExtra) {
      aviso('DEMO fisica pendiente de validacion.');
      return;
    }

    if (puntero !== null) {
      aviso('Suelta el joystick antes de utilizar los extras.');
      return;
    }

    const t = token;
    const generacion = generacionParada;

    pendiente = pendiente.catch(() => {}).then(async () => {
      if (!activo() || token !== t || generacion !== generacionParada) return;
      if (!codigosPermitidos.has(codigoExtra)) { aviso('Extra no permitido para este turno'); return; }

      try {
        const respuesta = await api(
          '/invitado/exhibicion/sesiones/comandos',
          {codigo_comando: codigoExtra, duracion_ms: 250},
          t
        );

        aviso(respuesta.publicado
          ? nombresExtrasFisicosV11[indice] +
            ': orden publicada, sin confirmacion del hardware.'
          : 'Orden no publicada.');



      } catch (error) {
        aviso(nombresExtrasFisicosV11[indice] +
          ': ' + error.message);
        await detener(t);
      }
    });
  }, true);
  // Impedir que el controlador virtual deshabilite DETENER
  // mientras exista una sesion fisica autorizada.
  if (botonDetenerFisico) {
    new MutationObserver(() => {
      if (activo() && botonDetenerFisico.disabled) {
        botonDetenerFisico.disabled = false;
      }
    }).observe(botonDetenerFisico, {
      attributes: true,
      attributeFilter: ['disabled']
    });
  }

  // DETENER central durante una sesion fisica autorizada.
  document.addEventListener('click', e => {
    if (!activo()) return;
    if (!(e.target instanceof Element)) return;
    if (!e.target.closest('#btnDetener')) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    const t = token;
    generacionParada++;
    puntero = null;
    zonaActiva = null;
    ultimoCodigo = 0;

    // Solicitar DETENER inmediatamente.
    void detener(t);

    // Repetir DETENER tras los comandos pendientes,
    // evitando que una solicitud anterior deje el motor activo.
    pendiente = pendiente.catch(() => {}).then(() => detener(t));

    aviso('DETENER fisico solicitado al vehiculo.');
  }, true);

  function direccionDeEvento(el,e) {
    const b=el.getBoundingClientRect();
    const x=e.clientX-b.left-b.width/2, y=e.clientY-b.top-b.height/2;
    const radio=Math.min(b.width,b.height)/2;
    if(Math.hypot(x,y)<radio*.18)return null;
    return Math.abs(x)>Math.abs(y)?(x<0?'izquierda':'derecha'):(y<0?'arriba':'abajo');
  }
  function pintarJoystick(zona,e,dir) {
    const sufijo=zona.id==='joystickBrazo'?'Brazo':'';
    const perilla=document.getElementById('joystickPerilla'+sufijo);
    const salida=document.getElementById(sufijo?'brazoActual':'direccionActual');
    if(perilla) {
      const r=zona.getBoundingClientRect();
      const x=e.clientX-r.left-r.width/2, y=e.clientY-r.top-r.height/2;
      const radio=Math.min(r.width,r.height)/2;
      const d=Math.hypot(x,y), f=Math.min(1,(radio*.52)/(d||1));
      perilla.style.left=`${50+x*f/(r.width||1)*100}%`;
      perilla.style.top=`${50+y*f/(r.height||1)*100}%`;
    }
    if(salida)salida.textContent=(dir||'NEUTRAL')+' · EXHIBICIÓN FÍSICA';
  }
  function centrarJoystick() {
    if(!zonaActiva)return;
    const sufijo=zonaActiva.id==='joystickBrazo'?'Brazo':'';
    const perilla=document.getElementById('joystickPerilla'+sufijo);
    const salida=document.getElementById(sufijo?'brazoActual':'direccionActual');
    if(perilla){perilla.style.left='50%';perilla.style.top='50%';}
    if(salida)salida.textContent='NEUTRAL · EXHIBICIÓN FÍSICA';
  }
  function mover(code) {
    if (!activo() || !code || !codigosPermitidos.has(code)) return;
    const ahora=Date.now();
    if (code===ultimoCodigo && ahora-ultimoEnvio<650) return;
    ultimoCodigo=code;ultimoEnvio=ahora;
    const t=token;
    const generacion = generacionParada;
    // Se serializan comandos: nunca se envía simultáneamente otro movimiento.
    pendiente=pendiente.catch(()=>{}).then(async()=>{
      if (!activo() || token!==t || generacion!==generacionParada) return;
      try {
        const d=await api('/invitado/exhibicion/sesiones/comandos',{codigo_comando:code,duracion_ms:350},t);
        aviso(d.publicado?'Orden enviada a API/WSS (NO es confirmación física del motor).':'Orden no publicada');
      } catch(e) {
        aviso(`Movimiento no ejecutado: ${e.message}`);
        await detener(t);
      }
    });
  }
  function elJoystick(target){
    if (!(target instanceof Element))return null;
    const zona=target.closest('#joystick, #joystickBrazo');
    return zona && CODIGOS[zona.id] ? zona : null;
  }
  // Capturar antes de los handlers de simulación; sin sesión física los deja intactos.
  document.addEventListener('pointerdown', e=>{
    const zona=elJoystick(e.target); if(!zona || !activo()) return;
    e.preventDefault();e.stopImmediatePropagation();
    if (puntero!==null)return;
    puntero=e.pointerId;zonaActiva=zona;
    try{zona.setPointerCapture(puntero);}catch(_){}
    const dir=direccionDeEvento(zona,e);
    pintarJoystick(zona,e,dir);
    mover(CODIGOS[zona.id][dir]);
  }, true);
  document.addEventListener('pointermove', e=>{
    if(!activo()||puntero!==e.pointerId||!zonaActiva)return;
    e.preventDefault();e.stopImmediatePropagation();
    const dir=direccionDeEvento(zonaActiva,e);
    pintarJoystick(zonaActiva,e,dir);
    if(dir)mover(CODIGOS[zonaActiva.id][dir]);
  },true);

  // Parada prioritaria al soltar o cancelar el joystick.
  for (const tipo of ['pointerup', 'pointercancel']) {
    document.addEventListener(tipo, e => {
      if (!activo() || puntero !== e.pointerId) return;

      e.preventDefault();
      e.stopImmediatePropagation();

      generacionParada++;
      puntero = null;
      zonaActiva = null;
      ultimoCodigo = 0;

      const t = token;

      // DETENER sin esperar la cola.
      void detener(t);

      // Segunda solicitud tras las operaciones en curso.
      pendiente = pendiente.catch(() => {}).then(() => detener(t));
    }, true);
  }

  // Parada prioritaria al ocultar la pagina.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !token) return;

    generacionParada++;
    puntero = null;
    zonaActiva = null;
    ultimoCodigo = 0;

    const t = token;

    void detener(t);
    pendiente = pendiente.catch(() => {}).then(() => detener(t));
  });


  // Cierre inesperado de la pagina.
  // La finalizacion es de mejor esfuerzo.
  window.addEventListener('pagehide', () => {
    if (!token) return;

    generacionParada++;

    fetch(API + '/invitado/exhibicion/sesiones/finalizar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: '{}',
      keepalive: true,
      cache: 'no-store'
    }).catch(() => {});
  });


  // ARMO-DEMO-FISICA-V14
  // Se añade dentro del controlador físico V10 para REUTILIZAR su token en
  // memoria, su API autorizada y los mecanismos de DETENER ya existentes.
  // No conecta con la API original sin autenticación.
  let demoFisicaEnCursoV14 = false;
  let demoFisicaCanceladaV14 = false;
  // Unico recorrido DEMO compartido con el comprador; distinto token/endpoint
  // por cada rol, comprobados en FastAPI antes de publicar movimientos.
  const demoFisicaPasosV14 = compartido.pasosDemo;
  const exDemoV14 = document.getElementById('btnEjecutarDemo');
  const exCancelDemoV14 = document.getElementById('btnCancelarDemo');
  const demoOriginalV14 = exDemoV14;
  const cancelarOriginalV14 = exCancelDemoV14;
  function demoFisicaPermitidaV15() {
    return codigosPermitidos.has(13) &&
      demoFisicaPasosV14.every(paso => codigosPermitidos.has(paso.codigo));
  }
  function anunciarEstadoFisicoV15() {
    window.dispatchEvent(new CustomEvent('armo:invitado-modo-fisico', {
      detail:{activo:activo(),demoEnCurso:demoFisicaEnCursoV14, demoDisponible:demoFisicaPermitidaV15()}
    }));
  }
  let demoUltimoEstadoV14 = false;
  const refrescarDemoV14 = () => {
    const autorizada = activo();
    const puedeDemo = autorizada && demoFisicaPermitidaV15();
    // Son los MISMOS botones de DEMO principal; no crear controles alternativos.
    // Sin sesion fisica NO tocar los disabled: los gobierna la DEMO virtual.
    if (autorizada) {
      if (exDemoV14) exDemoV14.disabled = !puedeDemo || demoFisicaEnCursoV14;
      const demoExtra = document.querySelectorAll('.extras-mini-grid .btn-extra-mini')[3];
      if (demoExtra) demoExtra.disabled = !puedeDemo || demoFisicaEnCursoV14;
      if (exCancelDemoV14) exCancelDemoV14.disabled = !demoFisicaEnCursoV14;
    }
    if (autorizada !== demoUltimoEstadoV14) {
      if (demoOriginalV14) demoOriginalV14.textContent = autorizada ? 'EJECUTAR DEMO PROGRAMADA' : 'Ejecutar DEMO virtual';
      if (cancelarOriginalV14) cancelarOriginalV14.textContent = autorizada ? 'CANCELAR DEMO' : 'Cancelar DEMO virtual';
    }
    demoUltimoEstadoV14 = autorizada;
  };
  setInterval(refrescarDemoV14, 300);
  refrescarDemoV14();

  function solicitarCancelacionV14() {
    if (!demoFisicaEnCursoV14) return;
    demoFisicaCanceladaV14 = true;
    aviso('Cancelando DEMO física. DETENER solicitado; comprobar parada real.');
    const actual = token;
    if (actual) void detener(actual); // Prioridad de parada; también se repetirá al concluir el pulso.
  }

  async function ejecutarDemoFisicaV14() {
    if (!activo() || demoFisicaEnCursoV14) return;
    if (!demoFisicaPermitidaV15()) { aviso('DEMO no autorizada: faltan comandos permitidos'); return; }
    if (puntero !== null) { aviso('Suelta los joysticks antes de la DEMO.'); return; }
    const t = token;
    const g = generacionParada;
    // Cada orden dispone de su propia reserva y parada V12.
    demoFisicaEnCursoV14 = true;
    demoFisicaCanceladaV14 = false;
    refrescarDemoV14();
    anunciarEstadoFisicoV15();
    try {
      await pendiente.catch(() => {});
      for (const [indice, paso] of demoFisicaPasosV14.entries()) {
        if (!activo() || token !== t || g !== generacionParada || demoFisicaCanceladaV14) {
          throw Error('DEMO cancelada o sesión finalizada');
        }
        if (Date.now() + 4000 > caduca) throw Error('Queda poco tiempo de sesión para continuar la DEMO');
        aviso(`DEMO física ${indice+1}/${demoFisicaPasosV14.length}: ${paso.nombre} (${paso.ms} ms).`);
        const r = await api('/invitado/exhibicion/sesiones/comandos', {
          codigo_comando:paso.codigo,duracion_ms:paso.ms
        },t);
        if (!r || r.publicado !== true) throw Error('AWS no confirmó la publicación del comando');
        // El backend envía DETENER después de cada pulso; el margen evita
        // la reserva de un segundo y el solapamiento de comandos.
        await new Promise(resolve => setTimeout(resolve, 1450));
      }
      aviso('DEMO finalizada: órdenes publicadas, sin acuse eléctrico del ESP8266.');
    } catch (err) {
      aviso('DEMO interrumpida: ' + err.message + '. Verifica la parada física.');
    } finally {
      // La parada se solicita aunque falle un paso, expire el turno o
      // el usuario cancele. Ningún comando posterior puede iniciarse.
      demoFisicaCanceladaV14 = true;
      if (t && token === t) await detener(t);
      demoFisicaEnCursoV14 = false;
      refrescarDemoV14();
      anunciarEstadoFisicoV15();
    }
  }

  // La captura de click en window (abajo) reutiliza los botones existentes.
  // No asociar otro handler a los mismos botones: evita una DEMO duplicada.

  // Captura en window ANTES del controlador virtual de document.
  // Un invitado sin autorización conserva la DEMO virtual existente.
  window.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return;
    const objetivo = e.target.closest('button');
    if (!objetivo) return;
    const esDemoOriginal = objetivo.id === 'btnEjecutarDemo';
    const esCancelarOriginal = objetivo.id === 'btnCancelarDemo';
    const esBotonExtra = objetivo.matches('.extras-mini-grid .btn-extra-mini');
    const esExtraDemo = esBotonExtra &&
      Array.from(document.querySelectorAll('.extras-mini-grid .btn-extra-mini')).indexOf(objetivo) === 3;

    if (demoFisicaEnCursoV14 && (objetivo.id === 'btnDetener' || objetivo.id === 'armo-ex-v10-finalizar')) {
      demoFisicaCanceladaV14 = true;
      // El manejador físico original publica DETENER o finaliza la sesión.
      return;
    }
    if (demoFisicaEnCursoV14 && esBotonExtra) {
      e.preventDefault(); e.stopImmediatePropagation();
      aviso('DEMO en curso. Pulsa CANCELAR DEMO / DETENER para interrumpirla.');
      return;
    }
    if ((esDemoOriginal || esExtraDemo) && activo()) {
      e.preventDefault(); e.stopImmediatePropagation();
      void ejecutarDemoFisicaV14();
      return;
    }
    if (esCancelarOriginal && demoFisicaEnCursoV14) {
      e.preventDefault();e.stopImmediatePropagation();solicitarCancelacionV14();
    }
  }, true);
  window.addEventListener('pointerdown', e => {
    if (!demoFisicaEnCursoV14 || !(e.target instanceof Element)) return;
    if (e.target.closest('#joystick,#joystickBrazo')) {
      e.preventDefault();e.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('pagehide', () => { demoFisicaCanceladaV14 = true; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) demoFisicaCanceladaV14 = true;
  });

})();
