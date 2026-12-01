'use strict';
/* V14 - Reasignación comercial de UN prototipo. Solo con admin JWT real.
   El backend realiza parada + operación atómica y valida la concurrencia.
   No altera la asignación de EXC-ARMO-003 ni habilita hardware adicional. */
(() => {
  const BASE = 'https://vehiculo-iot.duckdns.org/v43';
  const STORAGE = 'armo:acceso-43-handoff';
  const seccion = document.getElementById('asignaciones');
  if (!seccion || document.getElementById('armo-cambio-v14')) return;
  const cont = document.createElement('section');
  cont.id = 'armo-cambio-v14';
  cont.className = 'armo-cambio-v14';
  cont.innerHTML = `
    <div class="armo-cambio-titular">
      <div><h3>Demostración física · Cambiar comprador</h3>
        <p>Prototipo EXC-ARMO-001 (ID 1). Solo una cuenta lo controla a la vez. Las demás unidades comerciales conservan su registro.</p>
      </div>
      <button type="button" id="armo-cambio-recargar">Consultar permisos</button>
    </div>
    <p id="armo-cambio-actual" role="status">Consulta la asignación vigente antes de cambiar.</p>
    <div id="armo-cambio-clientes" class="armo-cambio-botones" aria-label="Compradores disponibles"></div>
    <section class="armo-invitado-panel" aria-labelledby="armo-invitado-titulo">
      <h4 id="armo-invitado-titulo">Invitado · turno supervisado</h4>
      <p>Genera un código temporal para la misma excavadora sin cambiar el comprador asignado. Solo una sesión puede moverla a la vez.</p>
      <div class="armo-cambio-botones">
        <button type="button" id="armo-cambio-invitar">Invitado · generar código</button>
        <button type="button" id="armo-cambio-revocar">Finalizar Invitado / DETENER</button>
      </div>
      <p id="armo-cambio-invitado-estado" role="status" aria-live="polite"></p>
    </section>
    <div class="armo-cambio-pie">
      <button type="button" id="armo-cambio-restaurar" disabled>Restaurar Comprador3</button>
      <p id="armo-cambio-estado" role="status" aria-live="polite"></p>
    </div>`;
  const panel = seccion.querySelector('.panel');
  if (panel) seccion.insertBefore(cont, panel);
  else seccion.append(cont);
  const $ = id => cont.querySelector('#' + id);
  const actual = $('armo-cambio-actual');
  const lista = $('armo-cambio-clientes');
  const estado = $('armo-cambio-estado');
  const restaurar = $('armo-cambio-restaurar');
  const consultar = $('armo-cambio-recargar');
  const invitar = $('armo-cambio-invitar');
  const revocar = $('armo-cambio-revocar');
  const estadoInvitado = $('armo-cambio-invitado-estado');
  let instantanea = null, trabajando = false;
  function auth() {
    const data = JSON.parse(sessionStorage.getItem(STORAGE) || 'null');
    if (!data || data.rol !== 'administrador' || !data.jwt || Number(data.vence) < Date.now()) {
      throw new Error('Inicia sesión nuevamente como administrador.');
    }
    return data.jwt;
  }
  async function api(path, metodo = 'GET', body) {
    const headers = {Accept:'application/json', Authorization: 'Bearer ' + auth()};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, {method:metodo,headers,cache:'no-store',
      ...(body === undefined ? {} : {body:JSON.stringify(body)})});
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Error((typeof data.detail === 'string' ? data.detail : 'Solicitud rechazada') + ` (HTTP ${res.status})`);
    return data;
  }
  function ocupando(m) {
    trabajando = m;
    consultar.disabled = m;
    restaurar.disabled = m || !instantanea || instantanea.ocupado || Number(instantanea.actual.id_usuario) === 4;
    invitar.disabled = m || !!instantanea?.ocupado;
    revocar.disabled = m;
    lista.querySelectorAll('button').forEach(b => {
      b.disabled = m || !!instantanea?.ocupado || Number(b.dataset.usuario) === Number(instantanea?.actual.id_usuario);
    });
  }
  async function cargar() {
    if (trabajando) return;
    trabajando = true; consultar.disabled = true; restaurar.disabled = true; invitar.disabled = true; revocar.disabled = true;
    lista.replaceChildren(); estado.textContent='Consultando asignaciones reales en AWS...';
    try {
      const d = await api('/admin/demo-fisica/estado');
      instantanea = d;
      actual.textContent=`Titular actual: ${d.actual.comprador} (${d.actual.correo}). Asignación #${d.actual.id_asignacion}${d.ocupado ? '. Control ocupado o bloqueado.' : '. Equipo libre de turno.'}`;
      for (const c of d.compradores) {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.usuario = String(c.id_usuario);
        b.textContent = `${c.nombre} (${c.correo})`;
        b.disabled = d.ocupado || Number(c.id_usuario) === Number(d.actual.id_usuario);
        b.addEventListener('click', () => cambiar(c.id_usuario, c.nombre));
        lista.append(b);
      }
      restaurar.disabled = d.ocupado || Number(d.actual.id_usuario) === 4;
      invitar.disabled = d.ocupado;
      revocar.disabled = false;
      estadoInvitado.textContent = d.invitado_activo
        ? 'Hay un Invitado con sesión activa. Para cambiar comprador, utiliza Finalizar Invitado / DETENER y verifica la parada física.'
        : 'Invitado disponible por código autorizado. El comprador conserva su asignación comercial.';
      estado.textContent = d.ocupado
        ? 'El vehículo está ocupado o bloqueado. Finaliza Invitados y verifica DETENER antes de cambiar.'
        : 'Selecciona al comprador que hará la demostración. Se revocará la asignación vigente y se creará otra.';
    } catch (error) { instantanea = null; actual.textContent = 'No se pudo consultar la asignación.';
      estado.textContent = 'ERROR: ' + error.message; estadoInvitado.textContent = 'No se pudo confirmar el estado de Invitados.'; }
    finally {trabajando = false; consultar.disabled = false; if (!instantanea) { invitar.disabled = true; revocar.disabled = true; } }
  }
  async function cambiar(id, nombre) {
    if (trabajando || !instantanea || instantanea.ocupado) return;
    if (Number(id) === Number(instantanea.actual.id_usuario)) return;
    const texto = `¿Cambiar EXC-ARMO-001 de ${instantanea.actual.comprador} a ${nombre}?\n\n` +
      'Antes de confirmar, detén la grúa, finaliza Invitados y asegúrate de que nadie la esté utilizando. La nueva asignación será real y quedará en RDS.';
    if (!window.confirm(texto)) return;
    estado.textContent='Validando permisos, enviando DETENER y actualizando RDS...';
    ocupando(true);
    let avisoFinal = '';
    try {
      const r = await api('/admin/demo-fisica/cambiar','POST',{
        id_asignacion_esperada: Number(instantanea.actual.id_asignacion),
        id_usuario_destino:Number(id), confirmacion_parada:true
      });
      avisoFinal=`Cambio guardado (#${r.id_asignacion_nueva}). DETENER publicado; comprueba físicamente la parada. El comprador debe actualizar Mis vehículos.`;
    } catch (error) { avisoFinal='No se cambió la asignación: ' + error.message + '. Revisa el estado antes de reintentar.'; }
    finally {ocupando(false); await cargar(); estado.textContent = avisoFinal + ' ' + estado.textContent;}
  }
  invitar.addEventListener('click', () => {
    if (trabajando || !instantanea || instantanea.ocupado) return;
    const botonV12 = document.getElementById('armo-admin-turnos-abrir');
    if (!botonV12) {
      estadoInvitado.textContent = 'No se encontró el módulo Código de invitado V12. Actualiza Administración e inténtalo de nuevo.';
      return;
    }
    estadoInvitado.textContent = 'Confirma el consentimiento presencial, genera el código y entrégalo solo al Invitado.';
    botonV12.click(); // Reutilizar diálogo administrativo existente, sin duplicar manejo de códigos.
  });
  revocar.addEventListener('click', async () => {
    if (trabajando || !instantanea) return;
    if (!window.confirm('¿Finalizar el acceso de Invitado y enviar DETENER a EXC-ARMO-001?\n\nConfirma que la excavadora esté en un área despejada.')) return;
    ocupando(true);
    estadoInvitado.textContent = 'Revocando acceso de Invitado y enviando DETENER...';
    let mensaje;
    try {
      const resultado = await api('/admin/exhibicion/unidades/1/revocar', 'POST', {});
      if (resultado.revocada !== true || resultado.orden_detener_publicada !== true) {
        throw Error('AWS no confirmó la revocación y publicación de DETENER');
      }
      mensaje = 'Acceso de Invitado revocado. DETENER publicado en AWS; comprueba que los motores estén realmente detenidos.';
    } catch (error) {
      mensaje = 'ATENCIÓN: ' + error.message + '. No se confirmó la parada física; utiliza el corte de seguridad si es necesario.';
    } finally {
      ocupando(false);
      await cargar();
      estadoInvitado.textContent = mensaje;
    }
  });
  restaurar.addEventListener('click', () => cambiar(4,'Comprador3'));
  consultar.addEventListener('click', cargar);
  // Consulta sólo cuando el usuario pide verla; no crea sesión en segundo plano.
  cargar();
})();
