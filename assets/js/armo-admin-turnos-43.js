"use strict";
/* Turnos 4.3: interfaz opcional del administrador.
 * Reutiliza el JWT administrativo validado en sessionStorage por armo-guard-43.js.
 * No persiste codigos ni credenciales; todas las autorizaciones se validan en AWS.
 */
(() => {
  const API = 'https://vehiculo-iot.duckdns.org/v43';
  const STORAGE = 'armo:acceso-43-handoff';

  function jwtAdmin() {
    try {
      const sesion = JSON.parse(sessionStorage.getItem(STORAGE) || 'null');
      if (sesion?.rol === 'administrador' && sesion.jwt && Number(sesion.vence) > Date.now()) {
        return sesion.jwt;
      }
    } catch (_) {}
    throw Error('Inicia sesion como administrador antes de generar codigos.');
  }
  async function solicitar(ruta, body) {
    const r = await fetch(API + ruta, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Authorization': 'Bearer ' + jwtAdmin(),
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(body ?? {})
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw Error((typeof data.detail === 'string' ? data.detail : 'Error de autorizacion') + ` (HTTP ${r.status})`);
    }
    return data;
  }

  function preparar() {
    const seccion = document.getElementById('asignaciones');
    if (!seccion || document.getElementById('armo-admin-turnos-abrir')) return;
    const titulo = seccion.querySelector('.titulo-seccion') || seccion;
    const abrir = document.createElement('button');
    abrir.id = 'armo-admin-turnos-abrir';
    abrir.type = 'button';
    abrir.className = 'accion';
    abrir.textContent = 'Código de invitado';
    titulo.appendChild(abrir);

    const velo = document.createElement('div');
    velo.id = 'armo-modal-turnos-v1';
    velo.style.cssText = 'display:none;position:fixed;z-index:20000;inset:0;background:rgba(3,7,18,.84);align-items:center;justify-content:center;padding:18px;overflow:auto';
    const panel = document.createElement('div');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'armo-turnos-titulo');
    panel.style.cssText = 'background:#15243a;color:#f1f5f9;max-width:490px;width:100%;padding:23px;border:1px solid #748299;border-radius:13px;box-shadow:0 22px 55px #0008';
    panel.innerHTML = `
      <h3 id="armo-turnos-titulo" style="margin:0 0 9px">Invitado · turno físico supervisado</h3>
      <p style="margin:8px 0 16px;font-size:.92rem">La asignación del comprador se conserva. El invitado recibe un turno de hasta 60 s; durante ese turno el comprador no puede mover la grúa mediante Control 4.3.</p>
      <label for="armo-turnos-unidad" style="display:block;margin-bottom:5px">ID de unidad física</label>
      <input id="armo-turnos-unidad" type="number" min="1" step="1" value="1" style="width:100%;padding:9px;margin-bottom:12px;border-radius:5px">
      <label style="display:flex;gap:9px;align-items:flex-start;font-size:.88rem;margin:0 0 15px">
        <input id="armo-turnos-consent" type="checkbox" style="margin-top:4px">
        <span>Confirmo autorización presencial del titular y que la zona de movimiento está despejada. Para unidades asignadas, esta confirmación es obligatoria.</span>
      </label>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
        <button id="armo-turnos-generar" type="button">Generar código</button>
        <button id="armo-turnos-revocar" type="button">Revocar y DETENER</button>
        <button id="armo-turnos-cerrar" type="button">Cerrar</button>
      </div>
      <p id="armo-turnos-estado" role="status" style="min-height:1.5em"></p>
      <div id="armo-turnos-resultado" style="display:none">
        <p><strong>Código temporal (solo mostrar al invitado):</strong></p>
        <code id="armo-turnos-codigo" style="word-break:break-all;background:#08162c;color:#fff;padding:9px;display:block;border-radius:5px"></code>
        <button id="armo-turnos-copiar" type="button" style="margin:10px 0">Copiar código</button>
        <p style="font-size:.84rem">Cierra este cuadro al entregar el código. No lo publiques ni lo captures en evidencias.</p>
      </div>`;
    velo.appendChild(panel);
    document.body.appendChild(velo);
    const $ = id => panel.querySelector('#' + id);
    const status = $('armo-turnos-estado');
    const resultado = $('armo-turnos-resultado');
    const codigo = $('armo-turnos-codigo');
    const obtenerId = () => {
      const n = Number($('armo-turnos-unidad').value);
      if (!Number.isSafeInteger(n) || n < 1) throw Error('Introduce un ID de unidad válido.');
      return n;
    };
    function abrirModal() { velo.style.display = 'flex'; abrir.disabled = true; $('armo-turnos-unidad').focus(); }
    function cerrarModal() { velo.style.display = 'none'; abrir.disabled = false; codigo.textContent = ''; resultado.style.display = 'none'; status.textContent = ''; abrir.focus(); }
    abrir.addEventListener('click', abrirModal);
    $('armo-turnos-cerrar').addEventListener('click', cerrarModal);
    velo.addEventListener('click', e => { if (e.target === velo) cerrarModal(); });
    velo.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarModal(); });

    $('armo-turnos-generar').addEventListener('click', async () => {
      const boton = $('armo-turnos-generar');
      boton.disabled = true;
      codigo.textContent = '';
      resultado.style.display = 'none';
      status.textContent = 'Solicitando autorización a AWS...';
      try {
        const id = obtenerId();
        const r = await solicitar(`/admin/exhibicion/unidades/${id}/autorizar`, {
          consentimiento_titular: $('armo-turnos-consent').checked
        });
        if (!r.codigo_autorizacion) throw Error('AWS no devolvió un código temporal.');
        codigo.textContent = r.codigo_autorizacion;
        resultado.style.display = 'block';
        status.textContent = 'Código emitido. Vence en ' + Number(r.vence_en_segundos || 300) + ' segundos. Entregar presencialmente.';
      } catch (e) { status.textContent = e.message; }
      finally { boton.disabled = false; }
    });
    $('armo-turnos-copiar').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(codigo.textContent); status.textContent = 'Código copiado. Entrégalo solamente al invitado.'; }
      catch (_) { status.textContent = 'Selecciona el código para copiarlo manualmente.'; }
    });
    $('armo-turnos-revocar').addEventListener('click', async () => {
      if (!window.confirm('¿Revocar el turno de invitado y solicitar DETENER físico?')) return;
      const boton = $('armo-turnos-revocar');
      boton.disabled = true;
      try {
        const id = obtenerId();
        const r = await solicitar(`/admin/exhibicion/unidades/${id}/revocar`, {});
        codigo.textContent = '';
        resultado.style.display = 'none';
        status.textContent = 'Revocación registrada. DETENER publicado en API/WSS; comprueba físicamente la parada.';
      } catch (e) { status.textContent = 'ATENCIÓN: ' + e.message + '. Comprueba la parada física.'; }
      finally { boton.disabled = false; }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', preparar);
  else preparar();
})();
