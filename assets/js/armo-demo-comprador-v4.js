"use strict";
/* Presentacion de DEMO compartida entre Compradores e Invitados.
 * Reutiliza los botones de ambos perfiles; NO publica movimientos ni genera
 * autorizacion. Los servicios fisicos existentes comprueban cada sesion en AWS.
 */
(() => {
  const pagina = location.pathname.split('/').pop();
  const invitado = pagina === 'invitado.html';
  if (pagina !== 'control.html' && !invitado) return;
  const ejecutar = document.getElementById('btnEjecutarDemo');
  const cancelar = document.getElementById('btnCancelarDemo');
  const panel = ejecutar?.closest('section.panel');
  if (!ejecutar || !cancelar || !panel) return;
  document.body.classList.add('armo-demo-comprador-v4');
  const bloque = document.createElement('div');
  bloque.className = 'armo-demo-info-v4';
  const titulo = document.createElement('strong');
  titulo.textContent = 'DEMO programada · EXCAVADORA-ARMO';
  const recorrido = document.createElement('p');
  recorrido.textContent = 'Secuencia: Avanzar · Girar derecha · Excavar · Descargar pala · Retroceder. Cada movimiento lleva DETENER.';
  const estado = document.createElement('p');
  estado.className = 'armo-demo-estado-v4';
  estado.setAttribute('role', 'status');
  estado.setAttribute('aria-live', 'polite');
  const advertencia = document.createElement('p');
  advertencia.className = 'armo-demo-nota-v4';
  advertencia.textContent = invitado ? 'La API verifica el turno temporal y los comandos permitidos. La publicación no confirma recepción del ESP8266.' : 'Solo ejecuta órdenes si FastAPI confirma propiedad, permisos y comandos habilitados. No equivale a una DEMO almacenada en MySQL.';
  bloque.append(titulo, recorrido, estado, advertencia);
  panel.querySelector('h2')?.insertAdjacentElement('afterend',bloque);
  // El panel y sus botones son compartidos. El catalogo virtual del invitado
  // permanece visible SIN autorizacion fisica; desaparece durante el turno.
  const catalogoVirtual = invitado ? document.getElementById('armo-guest-catalogo-v4') : null;
  if (!invitado) {
    ejecutar.textContent = 'EJECUTAR DEMO PROGRAMADA';
    cancelar.textContent = 'CANCELAR DEMO';
  }
  let autorizado = false;
  let permitida = false;
  let enCurso = false;
  let mensaje = 'Validando acceso del comprador. La DEMO permanece bloqueada.';
  function pintar() {
    if (invitado) {
      // Nunca tomar el control de la DEMO virtual sin sesion fisica autorizada.
      // Los botones virtuales siguen gobernados por armo-invitado-original-43.js.
      bloque.hidden = !autorizado;
      bloque.style.display = autorizado ? '' : 'none';
      if (catalogoVirtual) {
        catalogoVirtual.hidden = autorizado;
        catalogoVirtual.style.display = autorizado ? 'none' : '';
      }
      if (!autorizado) return;
      ejecutar.textContent = 'EJECUTAR DEMO PROGRAMADA';
      cancelar.textContent = 'CANCELAR DEMO';
    }
    const puede = autorizado && permitida;
    const puedeEjecutar = puede && !enCurso;
    const puedeCancelar = puede && enCurso;
    if (ejecutar.disabled !== !puedeEjecutar) ejecutar.disabled = !puedeEjecutar;
    if (cancelar.disabled !== !puedeCancelar) cancelar.disabled = !puedeCancelar;
    if (estado.textContent !== mensaje) estado.textContent = mensaje;
  }
  // app.js original también controla el atributo disabled. La sincronización
  // NO genera una autorización: únicamente refleja la señal comprobada por
  // control-remoto-comprador.js tras consultar al backend.
  const observador = new MutationObserver(pintar);
  observador.observe(ejecutar,{attributes:true,attributeFilter:['disabled']});
  observador.observe(cancelar,{attributes:true,attributeFilter:['disabled']});
  // Invitado: misma tarjeta visible que el comprador, pero la autorizacion
  // es exclusivamente el evento generado DESPUES de validar el token temporal
  // en AWS. Este modulo no crea sesiones ni publica movimientos.
  if (invitado) window.addEventListener('armo:invitado-modo-fisico', evento => {
    autorizado = evento.detail?.activo === true;
    permitida = autorizado && evento.detail?.demoDisponible === true;
    enCurso = autorizado && evento.detail?.demoEnCurso === true;
    mensaje = !autorizado ? 'Sin acceso fisico. Puedes usar la DEMO virtual.' :
      !permitida ? 'DEMO fisica bloqueada: faltan comandos autorizados para este turno.' :
      enCurso ? 'DEMO programada en curso. Puedes cancelar o solicitar DETENER.' :
      'Codigo temporal validado. Verifica la zona despejada. AWS no confirma la recepcion del ESP8266.';
    pintar();
  });
  if (!invitado) window.addEventListener('armo:comprador-control-autorizado',evento=>{
    autorizado = evento.detail?.autorizado === true;
    permitida = evento.detail?.demoDisponible === true;
    mensaje = !autorizado ? 'DEMO bloqueada: comprador sin autorización física.' :
      !permitida ? 'DEMO bloqueada: faltan movimientos autorizados en el catálogo de este vehículo.' :
      'DEMO lista. Verifica que la excavadora esté despejada y supervisada antes de ejecutar.';
    pintar();
  });
  if (!invitado) window.addEventListener('armo:comprador-control-revocado',()=>{
    autorizado=false;permitida=false;enCurso=false;
    mensaje='Sesión cerrada. DEMO deshabilitada.';
    pintar();
  });
  if (!invitado) window.addEventListener('armo:demo-comprador-estado',evento=>{
    enCurso = evento.detail?.activo === true;
    mensaje = enCurso ? 'DEMO programada en curso. Puedes cancelarla o usar DETENER.' :
      (autorizado && permitida ? 'DEMO finalizada o cancelada. Revisa MONITOREO para los movimientos registrados.' : mensaje);
    pintar();
  });
  pintar();
})();
