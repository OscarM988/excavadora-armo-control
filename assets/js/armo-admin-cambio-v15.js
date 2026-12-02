"use strict";
/* ARMO V15 - Solicitud explícita de traspaso, con guardia física conservada.
 * El navegador NO desbloquea reservas ni autoriza motores. El servidor sigue
 * decidiendo si existe exclusividad y si el cambio puede confirmarse en RDS.
 */
(() => {
  const seccion = document.getElementById('asignaciones');
  if (!seccion || document.getElementById('armo-cambio-v15')) return;

  const cont = document.createElement('section');
  cont.id = 'armo-cambio-v15';
  cont.className = 'armo-cambio-v15';
  cont.innerHTML = `
    <div class="armo-cambio-titular">
      <div>
        <h3>Asignación comercial · EXC-ARMO-001</h3>
        <p>Vehículo ID 1. Selecciona un comprador para actualizar su titularidad en RDS. La asignación comercial no autoriza movimientos físicos.</p>
      </div>
      <button type="button" id="armo-cambio-recargar">Actualizar estado</button>
    </div>
    <p id="armo-cambio-actual" role="status" aria-live="polite">Consultando asignación…</p>
    <p id="armo-cambio-bloqueo" class="armo-cambio-aviso" role="status" aria-live="polite"></p>
    <div id="armo-cambio-clientes" class="armo-cambio-botones" aria-label="Seleccionar comprador"></div>
    <section class="armo-cambio-solicitud" aria-labelledby="armo-cambio-solicitud-titulo" hidden>
      <h4 id="armo-cambio-solicitud-titulo">Cambio solicitado</h4>
      <p id="armo-cambio-seleccion" aria-live="polite">Ningún comprador seleccionado.</p>
      <label class="armo-cambio-confirmacion">
        <input type="checkbox" id="armo-cambio-parada">
        <span>Confirmo personalmente que el equipo está inmóvil y que no hay otra persona utilizándolo.
          Esta confirmación no sustituye una comprobación física de parada.</span>
      </label>
      <div class="armo-cambio-botones">
        <button type="button" id="armo-cambio-confirmar" disabled>Confirmar cambio en RDS</button>
        <button type="button" id="armo-cambio-cancelar" class="secundario" disabled>Cancelar selección</button>
        <button type="button" id="armo-cambio-restaurar" class="secundario" disabled>Seleccionar Comprador3</button>
      </div>
      <p id="armo-cambio-estado" role="status" aria-live="polite"></p>
    </section>
    <section class="armo-invitado-panel" aria-labelledby="armo-invitado-titulo">
      <h4 id="armo-invitado-titulo">Invitado · turno supervisado</h4>
      <p>El código de invitado no modifica la asignación comercial. El servidor debe
        verificar exclusividad antes de permitir el turno.</p>
      <div class="armo-cambio-botones">
        <button type="button" id="armo-cambio-invitar">Seleccionar invitado / generar código</button>
        <button type="button" id="armo-cambio-revocar" class="secundario">Finalizar invitado / DETENER</button>
      </div>
      <p id="armo-cambio-invitado-estado" role="status" aria-live="polite"></p>
    </section>`;

  const panel = seccion.querySelector('.panel');
  if (panel) seccion.insertBefore(cont, panel);
  else seccion.append(cont);

  const $ = id => cont.querySelector('#' + id);
  const actual = $('armo-cambio-actual');
  const bloqueo = $('armo-cambio-bloqueo');
  const lista = $('armo-cambio-clientes');
  const seleccion = $('armo-cambio-seleccion');
  const solicitud = cont.querySelector('.armo-cambio-solicitud');
  const estado = $('armo-cambio-estado');
  const invitadoEstado = $('armo-cambio-invitado-estado');
  const consultar = $('armo-cambio-recargar');
  const confirmar = $('armo-cambio-confirmar');
  const cancelar = $('armo-cambio-cancelar');
  const restaurar = $('armo-cambio-restaurar');
  const parada = $('armo-cambio-parada');
  const avisoConfirmacion = cont.querySelector('.armo-cambio-confirmacion span');
  const invitar = $('armo-cambio-invitar');
  const revocar = $('armo-cambio-revocar');

  let instantanea = null;
  let pendiente = null;
  let trabajando = false;
  let autorizado = false;

  function api(path, method = 'GET', body) {
    const puente = window.armoAdminDemoApiV142;
    if (typeof puente !== 'function') {
      throw new Error('No se cargó el enlace administrativo; vuelve a iniciar sesión.');
    }
    return puente(path, {method, body});
  }

  // Solo comunica al diálogo de invitado un estado de interfaz; nunca autoriza físicamente.
  function publicarReserva(verificada, ocupada = true) {
    window.dispatchEvent(new CustomEvent('armo:reserva-v15', {
      detail: {verificada: Boolean(verificada), ocupada: Boolean(ocupada)}
    }));
  }

  function estadoConfiable() {
    return autorizado && Boolean(instantanea && typeof instantanea.ocupado === 'boolean' && Array.isArray(instantanea.compradores));
  }

  function disponible() {
    return estadoConfiable() && Boolean(instantanea.actual);
  }

  // El servidor debe anunciar de forma EXPLÍCITA esta operación y retener el lock.
  // Una reserva activa por sí sola nunca habilita botones ni autoriza movimientos.
  function soloComercialHabilitado() {
    return estadoConfiable() && instantanea.ocupado === true
      && instantanea.invitado_activo === false
      && instantanea.traspaso_solo_comercial_habilitado === true;
  }

  function buscarCompradorPorNombre(nombre) {
    const normalizar = valor => String(valor ?? '').normalize('NFKC').trim().replace(/\s+/g, '').toLowerCase();
    const compradores = Array.isArray(instantanea?.compradores) ? instantanea.compradores : [];
    return compradores.find(c => normalizar(c.nombre) === normalizar(nombre)) || null;
  }

  function actualizarControles() {
    solicitud.hidden = !pendiente;
    const valido = disponible();
    consultar.disabled = trabajando || !autorizado;
    const actualId = Number(instantanea?.actual?.id_usuario);
    lista.querySelectorAll('button[data-usuario]').forEach(b => {
      // Se puede SELECCIONAR aunque exista una reserva física.
      // El servidor continúa impidiendo CONFIRMAR cuando esté ocupado.
      b.disabled = trabajando || !valido || Number(b.dataset.usuario) === actualId;
      b.setAttribute('aria-pressed', String(Number(b.dataset.usuario) === Number(pendiente?.id)));
    });
    const espera = Boolean(instantanea?.ocupado);
    const soloComercial = soloComercialHabilitado();
    const traspasoPermitido = !espera || soloComercial;
    confirmar.disabled = trabajando || !valido || !pendiente || !traspasoPermitido || !parada.checked;
    confirmar.textContent = soloComercial
      ? 'Registrar solo titularidad en RDS (sin control físico)'
      : 'Confirmar cambio en RDS';
    avisoConfirmacion.textContent = soloComercial
      ? 'Confirmo que este cambio es SOLO comercial y NO autoriza movimiento ni libera ADMIN-DEMO43. Los motores permanecen sin alimentación.'
      : 'Confirmo personalmente que el equipo está inmóvil y que no hay otra persona utilizándolo. Esta confirmación no sustituye una comprobación física de parada.';
    cancelar.disabled = trabajando || !pendiente;
    const destino3 = buscarCompradorPorNombre('Comprador3');
    restaurar.disabled = trabajando || !valido || !destino3 || actualId === Number(destino3.id_usuario);
    parada.disabled = trabajando || !valido || !pendiente || !traspasoPermitido;
    // Reflejar la reserva real también en el botón; el backend valida de nuevo.
    invitar.disabled = trabajando || !estadoConfiable() || instantanea.ocupado;
    revocar.disabled = trabajando || !estadoConfiable() || !instantanea?.invitado_activo;
  }

  function establecerPendiente(id, nombre) {
    if (!disponible() || trabajando) return;
    if (Number(id) === Number(instantanea.actual.id_usuario)) return;
    pendiente = {id:Number(id), nombre:String(nombre)};
    parada.checked = false;
    seleccion.textContent = `Seleccionado: ${pendiente.nombre} (usuario ${pendiente.id}). Todavía NO se ha cambiado la asignación.`;
    if (soloComercialHabilitado()) {
      estado.textContent = 'La API 4.3 habilita SOLO el traspaso de propietario en RDS. La reserva física permanecerá bloqueada; no habrá control de motores.';
    } else if (instantanea.ocupado) {
      estado.textContent = 'Cambio en espera: existe una reserva o un invitado activo. '
        + 'El servidor no permite transferir el control hasta recuperar la parada segura. '
        + 'No se ha enviado ningún cambio a RDS.';
    } else {
      estado.textContent = 'Equipo sin reserva reportada. Comprueba la parada, marca la confirmación '
        + 'y pulsa “Confirmar cambio en RDS”.';
    }
    actualizarControles();
  }

  function construirCompradores() {
    lista.replaceChildren();
    const compradores = Array.isArray(instantanea?.compradores) ? instantanea.compradores : [];
    for (const c of compradores) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.usuario = String(c.id_usuario);
      b.textContent = `${c.nombre} (${c.correo})`;
      b.addEventListener('click', () => establecerPendiente(c.id_usuario, c.nombre));
      lista.append(b);
    }
    if (!compradores.length) {
      const p = document.createElement('p');
      p.textContent = 'La API no devolvió compradores activos.';
      lista.append(p);
    }
  }

  async function cargar() {
    if (trabajando || !autorizado) return;
    trabajando = true;
    actualizarControles();
    estado.textContent = 'Consultando la asignación real en AWS/RDS…';
    publicarReserva(false);
    try {
      const d = await api('/admin/demo-fisica/estado');
      if (!d || typeof d.ocupado !== 'boolean' || !Array.isArray(d.compradores)) {
        throw new Error('La API devolvió un estado incompleto.');
      }
      instantanea = d;
      publicarReserva(true, d.ocupado);
      actual.textContent = d.actual
        ? `Titular actual: ${d.actual.comprador} (${d.actual.correo}). Asignación #${d.actual.id_asignacion}.`
        : 'Unidad sin comprador asignado según esta consulta. El backend debe confirmar que sea de exhibición.';
      const tipo = (typeof d.tipo_bloqueo === 'string' && d.tipo_bloqueo)
        ? ` (${d.tipo_bloqueo})` : '';
      bloqueo.textContent = d.ocupado
        ? (soloComercialHabilitado()
          ? `RESERVA ACTIVA${tipo}. Se admite únicamente cambio comercial de titularidad en RDS, sin liberar control físico ni permitir invitados. Conserva ADMIN-DEMO43.`
          : `RESERVA ACTIVA${tipo}. Puedes elegir comprador, pero no confirmar traspaso ni generar invitado hasta que AWS autorice un procedimiento seguro. No borres vehiculo_1.lock ni ADMIN-DEMO43.`)
        : 'La API informa que no existe una reserva de control activa. La parada física sigue siendo obligatoria.';
      bloqueo.classList.toggle('activo', Boolean(d.ocupado));
      invitadoEstado.textContent = d.invitado_activo
        ? 'Hay un invitado activo. Finaliza su acceso antes de intentar otro turno; DETENER publicado no es prueba física de parada.'
        : d.ocupado
          ? 'No hay invitado activo informado; “Finalizar invitado” no elimina una reserva administrativa.'
          : 'Puedes abrir el diálogo de código de invitado, sujeto a autorización del servidor.';
      construirCompradores();
      if (pendiente) {
        const cliente = d.compradores.find(c => Number(c.id_usuario) === pendiente.id);
        if (!cliente || !d.actual || Number(d.actual.id_usuario) === pendiente.id) {
          pendiente = null;
          parada.checked = false;
          seleccion.textContent = 'Ningún cambio pendiente.';
        }
      }
      estado.textContent = pendiente
        ? (soloComercialHabilitado()
          ? `Puedes registrar solo la titularidad de ${pendiente.nombre} en RDS; el control físico seguirá bloqueado.`
          : d.ocupado
            ? `La selección de ${pendiente.nombre} sigue pendiente; NO se envió un cambio a RDS.`
            : `Puedes confirmar el cambio a ${pendiente.nombre} tras verificar la parada.`)
        : (d.ocupado
          ? 'Selecciona un comprador para dejar la solicitud preparada; la reserva física sigue protegida.'
          : 'Selecciona un comprador o solicita un turno de invitado.');
    } catch (error) {
      instantanea = null;
      publicarReserva(false);
      lista.replaceChildren();
      actual.textContent = 'No se pudo consultar la asignación.';
      bloqueo.textContent = 'No se pudo verificar la reserva: operación bloqueada.';
      bloqueo.classList.add('activo');
      invitadoEstado.textContent = 'Estado de invitado no confirmado.';
      estado.textContent = 'ERROR: ' + error.message;
    } finally {
      trabajando = false;
      actualizarControles();
    }
  }

  confirmar.addEventListener('click', async () => {
    const soloComercial = soloComercialHabilitado();
    if (!disponible() || trabajando || !pendiente || !parada.checked
        || (instantanea.ocupado && !soloComercial)) return;
    const solicitado = {...pendiente};
    const advertencia = soloComercial
      ? 'SOLO cambiará el propietario en RDS. ADMIN-DEMO43 permanecerá retenido y no se autoriza mover motores.'
      : 'Solo continúa si la parada fue comprobada personalmente. La API puede rechazar el cambio si sigue protegido.';
    if (!window.confirm(`¿Confirmar el traspaso comercial de EXC-ARMO-001 a ${solicitado.nombre}?\n\n${advertencia}`)) return;
    trabajando = true;
    actualizarControles();
    let resultado = '';
    try {
      const respuesta = await api(
        soloComercial ? '/admin/demo-fisica/traspaso-solo-comercial-bloqueado' : '/admin/demo-fisica/cambiar',
        'POST',
        soloComercial
          ? {id_asignacion_esperada: Number(instantanea.actual.id_asignacion), id_usuario_destino: solicitado.id}
          : {id_asignacion_esperada: Number(instantanea.actual.id_asignacion), id_usuario_destino: solicitado.id, confirmacion_parada: true}
      );
      if (soloComercial && (respuesta?.control_fisico_autorizado !== false || respuesta?.bloqueo_retenido !== true)) {
        throw new Error('Respuesta sin garantías de bloqueo; vuelve a consultar el estado de AWS/RDS.');
      }
      if (!respuesta?.asignado || !respuesta?.id_asignacion_nueva) {
        throw new Error('La API no confirmó una nueva asignación.');
      }
      resultado = `Asignación #${respuesta.id_asignacion_nueva} guardada en RDS para ${solicitado.nombre}. `
        + (soloComercial
          ? 'Solo cambió la titularidad comercial; los motores NO están autorizados y el bloqueo ADMIN-DEMO43 permanece.'
          : 'DETENER publicado no equivale a parada física confirmada; no conectes motores hasta completar la verificación.');
      pendiente = null;
      parada.checked = false;
      seleccion.textContent = 'Ningún cambio pendiente.';
    } catch (error) {
      resultado = `Resultado no confirmado: ${error.message}. Consulta el estado actual en RDS antes de reintentar; podría haberse registrado la operación.`;
      parada.checked = false;
    } finally {
      trabajando = false;
      await cargar();
      estado.textContent = resultado + ' ' + estado.textContent;
    }
  });

  cancelar.addEventListener('click', () => {
    if (trabajando) return;
    pendiente = null;
    parada.checked = false;
    seleccion.textContent = 'Ningún comprador seleccionado.';
    estado.textContent = 'Selección cancelada. No se modificó RDS.';
    actualizarControles();
  });

  restaurar.addEventListener('click', () => {
    const usuario = buscarCompradorPorNombre('Comprador3');
    if (usuario) establecerPendiente(usuario.id_usuario, usuario.nombre);
  });

  parada.addEventListener('change', actualizarControles);
  consultar.addEventListener('click', cargar);

  invitar.addEventListener('click', () => {
    if (!estadoConfiable() || trabajando) return;
    if (instantanea.ocupado) {
      invitadoEstado.textContent = 'Solicitud de invitado pendiente: existe una reserva activa. '
        + 'No se generará código mientras el backend no confirme disponibilidad. '
        + 'La revocación de invitado no recupera una reserva ADMIN-DEMO43.';
      return;
    }
    const boton = document.getElementById('armo-admin-turnos-abrir');
    if (!boton) {
      invitadoEstado.textContent = 'Falta el módulo Código de invitado. Actualiza la página.';
      return;
    }
    invitadoEstado.textContent = 'Confirma autorización presencial y genera el código desde el diálogo seguro.';
    boton.click();
  });

  revocar.addEventListener('click', async () => {
    if (!estadoConfiable() || trabajando || !instantanea.invitado_activo) return;
    if (!window.confirm('¿Revocar el invitado y solicitar DETENER?\n\n'
      + 'La publicación de DETENER no prueba que los motores se hayan detenido.')) return;
    trabajando = true;
    actualizarControles();
    let mensaje = '';
    try {
      const r = await api('/admin/exhibicion/unidades/1/revocar', 'POST', {});
      if (r?.revocada !== true || r?.orden_detener_publicada !== true) {
        throw new Error('AWS no confirmó la revocación y la publicación de DETENER.');
      }
      mensaje = 'Invitado revocado y DETENER publicado. Comprueba físicamente la parada; una marca ADMIN-DEMO43 no se libera aquí.';
    } catch (error) {
      mensaje = `ATENCIÓN: ${error.message}. Parada física NO confirmada.`;
    } finally {
      trabajando = false;
      await cargar();
      invitadoEstado.textContent = mensaje;
    }
  });

  window.addEventListener('armo:admin-session-v142', evento => {
    autorizado = Boolean(evento.detail?.activa);
    if (autorizado) {
      cargar();
    } else {
      instantanea = null;
      publicarReserva(false);
      pendiente = null;
      parada.checked = false;
      lista.replaceChildren();
      actual.textContent = 'Inicia sesión como administrador para consultar asignaciones.';
      bloqueo.textContent = '';
      seleccion.textContent = 'Ningún comprador seleccionado.';
      invitadoEstado.textContent = '';
      estado.textContent = '';
      actualizarControles();
    }
  });
  actualizarControles();
  // Las peticiones se inician solo cuando el evento de sesión JWT indica autenticación.
})();
