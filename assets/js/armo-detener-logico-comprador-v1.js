"use strict";
/* PRÁCTICA 4.3 — control únicamente para SOLICITAR DETENER lógico.
 * NO es parada física, NO autoriza motores, NO rearmar vehículo.
 * No depende de consultas de vehículos/capacidades de RDS en el navegador.
 * NO fusionar este archivo hasta instalar/verificar el backend 8005 preparado.
 */
(() => {
  if (location.pathname.split('/').pop() !== 'control.html') return;
  const destino = document.querySelector('.bloque-extras-centro');
  if (!destino) return;
  const API = 'https://vehiculo-iot.duckdns.org/v43';
  const sesionKey = 'armo:cliente-sesion-43';
  const panel = document.createElement('section');
  panel.setAttribute('aria-label', 'Solicitud de DETENER lógico');
  panel.style.cssText = 'max-width:240px;margin:8px auto;padding:8px;border:1px solid #94a3b8;border-radius:8px;text-align:center';
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.textContent = 'Solicitar DETENER lógico';
  boton.style.cssText = 'width:100%;background:#b91c1c;color:white;font-weight:700;border:0;border-radius:5px;padding:8px';
  const estado = document.createElement('p');
  estado.setAttribute('role', 'status');
  estado.setAttribute('aria-live', 'polite');
  estado.style.cssText = 'font-size:11px;margin:6px 0 0;line-height:1.35;color:#fff';
  estado.textContent = 'No es un paro físico independiente. No conectes los motores.';
  panel.append(boton, estado);
  destino.append(panel);

  let enProceso = false;
  let cerrada = false;
  function jwtVigente() {
    if (cerrada) return null;
    try {
      const s = JSON.parse(sessionStorage.getItem(sesionKey) || 'null');
      if (!s || typeof s.jwt !== 'string' || !s.jwt || !Number.isFinite(Number(s.vence))
          || Number(s.vence) <= Date.now()) return null;
      // Los permisos efectivos son verificados por la API, no por el navegador.
      return s.jwt;
    } catch (_) { return null; }
  }
  function actualizar() {
    boton.disabled = enProceso || !jwtVigente();
    if (!jwtVigente() && !enProceso) {
      estado.textContent = 'Requiere sesión de comprador vigente. No se ha enviado ninguna orden.';
    }
  }
  boton.addEventListener('click', async () => {
    if (enProceso) return;
    const jwt = jwtVigente();
    if (!jwt) { actualizar(); return; }
    enProceso = true;
    actualizar();
    estado.textContent = 'Solicitando DETENER lógico al servidor…';
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 6000);
    try {
      const respuesta = await fetch(API + '/usuario/vehiculos/1/ejecutar-comando', {
        method: 'POST',
        cache: 'no-store',
        signal: abort.signal,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + jwt
        },
        body: JSON.stringify({codigo_comando: 13, duracion_ms: 1})
      });
      if (!respuesta.ok) throw new Error('AWS HTTP ' + respuesta.status);
      const d = await respuesta.json();
      if (d?.orden_detener_publicada !== true || d?.confirmacion_fisica !== false
          || d?.rearme_autorizado !== false) {
        throw new Error('Respuesta sin constancia de solicitud de parada lógica');
      }
      estado.textContent = 'DETENER solicitado a AWS. ESP8266 y parada física NO confirmados. Bloqueo mantenido.';
    } catch (e) {
      estado.textContent = 'DETENER lógico NO confirmado (' + e.message + '). Mantén alimentación de motores desconectada.';
    } finally {
      clearTimeout(timeout);
      enProceso = false;
      actualizar();
    }
  });
  window.addEventListener('armo:comprador-control-revocado', () => {
    cerrada = true;
    actualizar();
  });
  window.addEventListener('pageshow', actualizar);
  actualizar();
})();
