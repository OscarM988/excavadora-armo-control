export const vehicle = 1;
export const base = 'https://vehiculo-iot.duckdns.org';
export const socketUrl = 'wss://vehiculo-iot.duckdns.org/ws/vehiculo/1';
// Activar solo tras validar la corrección de cancelación, fallo y STOP en EC2.
export const demoStopVerified = true;
export const routes = Object.freeze({
  lastState: `/estado/vehiculo/${vehicle}`,
  history: `/historial/vehiculo/${vehicle}`,
  health: '/', login: '/auth/login', commands: '/comandos/vehiculo/1',
  demos: '/demos/vehiculo/1', execution: '/demos/ejecucion/1',
  move: '/estado/movimiento', start: '/demos/ejecutar', cancel: '/demos/cancelar/1'
});
