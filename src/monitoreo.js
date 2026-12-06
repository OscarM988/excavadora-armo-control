import { readVehicleState, readVehicleHistory } from './api.js';
import { vehicle } from './config.js';

const panel = document.getElementById('monitoreo');
const vehicleName = document.getElementById('monitor-vehiculo');
const command = document.getElementById('monitor-comando');
const detail = document.getElementById('monitor-detalle');
const body = document.getElementById('monitor-filas');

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
let hasState = false;
let hasHistory = false;

async function refresh() {
  if (loading || panel.hidden) return;
  loading = true;
  if (!hasState) command.textContent = 'Cargando estado…';
  if (!hasHistory) body.replaceChildren();
  historyStatus.textContent = 'Consultando historial…';
  try {
    await Promise.all([
      readVehicleState().then(state => {
        showState(state);
        hasState = true;
      }).catch(error => {
        if (!hasState) command.textContent = 'Estado sin verificar';
        detail.textContent = `Error al actualizar el estado. ${error.message}`;
      }),
      readVehicleHistory().then(records => {
        showHistory(records);
        hasHistory = true;
      }).catch(error => {
        historyStatus.textContent = `Error al actualizar el historial. ${error.message}`;
      })
    ]);
  } finally {
    loading = false;
  }
}

document.querySelector('nav [aria-controls="monitoreo"]')
  .addEventListener('click', () => queueMicrotask(refresh));
