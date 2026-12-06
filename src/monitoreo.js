import { readVehicleState, readVehicleHistory } from './api.js';
import { vehicle } from './config.js';

const panel = document.getElementById('monitoreo');
const vehicleName = document.getElementById('monitor-vehiculo');
const command = document.getElementById('monitor-comando');
const detail = document.getElementById('monitor-detalle');
const body = document.getElementById('monitor-filas');

const stateStatus = document.createElement('small');
stateStatus.setAttribute('role', 'status');
detail.after(stateStatus);

const historyStatus = document.createElement('p');
historyStatus.setAttribute('role', 'status');
body.closest('table').after(historyStatus);

function backendTime(value) {
  const match = typeof value === 'string' &&
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}:\d{2})$/.exec(value);
  if (!match) throw new Error('Formato de fecha del servidor sin verificar.');
  return { date: `${match[3]}/${match[2]}/${match[1]}`, time: match[4] };
}

function showState(state) {
  if (state?.id_vehiculo !== vehicle || typeof state.vehiculo !== 'string' ||
      typeof state.comando !== 'string' || !Number.isSafeInteger(state.codigo)) {
    throw new Error('Respuesta de estado inválida.');
  }
  const { date, time } = backendTime(state.fecha_actualizacion);
  vehicleName.textContent = state.vehiculo;
  command.textContent = state.comando;
  detail.textContent = `Código ${state.codigo} · ${date} ${time} · Hora de la API`;
}

function showHistory(records) {
  if (!Array.isArray(records)) throw new Error('Respuesta de historial inválida.');

  const unique = new Map();
  for (const row of records) {
    if (row?.id_vehiculo !== vehicle) continue;
    if (!Number.isSafeInteger(row.id_historial) || row.id_historial < 1 ||
        typeof row.comando !== 'string') {
      throw new Error('Registro de historial inválido.');
    }
    if (row.origen === 'DEMO') continue;
    unique.set(row.id_historial, row);
  }

  const latest = [...unique.values()]
    .sort((a, b) => b.id_historial - a.id_historial)
    .slice(0, 10);

  const fragment = document.createDocumentFragment();
  latest.forEach((record, index) => {
    const { date, time } = backendTime(record.fecha_hora);
    const tr = document.createElement('tr');
    tr.dataset.historyId = String(record.id_historial);
    for (const value of [index + 1, record.comando, date, time]) {
      const td = document.createElement('td');
      td.textContent = String(value);
      tr.append(td);
    }
    fragment.append(tr);
  });

  body.replaceChildren(fragment);
  historyStatus.textContent = latest.length ? '' : 'Sin registros.';
}

let loading = false;
let refreshAfterReconnect = false;
let socketWasOnline = false;
let socketIsOnline = false;

export function monitorConnection(status) {
  const online = status === 'En l\u00ednea';
  if (online === socketIsOnline) return;
  socketIsOnline = online;

  if (!online) {
    stateRevision++;
    return;
  }

  const reconnected = socketWasOnline;
  socketWasOnline = true;
  if (!reconnected || panel.hidden) return;

  if (loading) {
    refreshAfterReconnect = true;
  } else {
    void refresh();
  }
}
let hasState = false;
let stateRevision = 0;
let hasHistory = false;


let historyRequest = null;
let historyPending = false;
let historyTimer = null;

function requestHistory() {
  if (panel.hidden) return;
  if (historyRequest) {
    historyPending = true;
    return historyRequest;
  }

  historyRequest = readVehicleHistory().then(records => {
  showHistory(records);
  hasHistory = true;
}).catch(error => {
  historyStatus.textContent = `Error al actualizar el historial. ${error.message}`;
}).finally(() => {
    historyRequest = null;
    if (historyPending) {
      historyPending = false;
      scheduleHistory();
    }
  });
  return historyRequest;
}

function scheduleHistory() {
  if (panel.hidden || historyTimer !== null) return;
  historyTimer = setTimeout(() => {
    historyTimer = null;
    if (!panel.hidden) void requestHistory();
  }, 200);
}

async function refresh() {
  if (loading || panel.hidden) return;
  loading = true;
  const revisionAtStart = stateRevision;
  if (!hasState) command.textContent = 'Cargando estado…';
  if (!hasHistory) body.replaceChildren();
  historyStatus.textContent = 'Consultando historial…';
  try {
    await Promise.all([
      readVehicleState().then(state => {
        if (revisionAtStart !== stateRevision) return;
        showState(state);
        stateStatus.textContent = '';
        hasState = true;
      }).catch(error => {
        if (revisionAtStart !== stateRevision) return;
        if (!hasState) command.textContent = 'Estado sin verificar';
        stateStatus.textContent = `Error al actualizar el estado por REST. ${error.message}`;
      }),
      requestHistory()
    ]);
  } finally {
    loading = false;
    if (refreshAfterReconnect) {
      refreshAfterReconnect = false;
      if (socketIsOnline && !panel.hidden) void refresh();
    }
  }
}

document.querySelector('nav [aria-controls="monitoreo"]')
  .addEventListener('click', () => queueMicrotask(refresh));

function showDemoStep(event) {
  const movement = event.movimiento;
  if (movement?.id_vehiculo !== vehicle || movement.origen !== 'DEMO') return;
  if (!Number.isSafeInteger(event.id_demo) || event.id_demo < 1) return;
  if (!Number.isSafeInteger(event.orden) || event.orden < 1) return;
  if (typeof movement.comando !== 'string' || !movement.comando.trim()) return;
  if (!Number.isSafeInteger(movement.codigo)) return;

  const timestamp = event.fecha_hora;
  if (typeof timestamp !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp)) {
    return;
  }

  command.textContent = movement.comando;
  detail.textContent = [
    `DEMO ${event.id_demo}, paso ${event.orden}`,
    `C\u00f3digo ${movement.codigo}`,
    `Hora del evento: ${timestamp.replace('T', ' ')}`
  ].join(' \u00b7 ');

  stateRevision++;
  hasState = true;
}

export function receiveMonitorEvent(event) {
  if (event?.id_vehiculo !== vehicle) return;
  if (event.tipo === 'demo_movimiento') {
    showDemoStep(event);
    return;
  }
  if (event.tipo !== 'estado_inicial' && event.tipo !== 'movimiento_individual') return;

  try {
    showState(event.estado);
  } catch {
    return;
  }

  stateRevision++;
  hasState = true;

  const movement = event.movimiento;
  if (event.tipo === 'movimiento_individual' &&
      movement?.id_vehiculo === vehicle &&
      movement.persistido === true &&
      movement.codigo === event.estado.codigo &&
      movement.comando === event.estado.comando) {
    scheduleHistory();
  }
}
