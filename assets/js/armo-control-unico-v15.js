"use strict";
/* V15: catalogo de gestos y DEMO compartido entre comprador e invitado.
 * Solo datos de interfaz; SIN sesiones, credenciales, llamadas de red o permisos.
 * Cada perfil mantiene su autorizacion exclusiva comprobada por la API.
 */
(() => {
  const direcciones = Object.freeze({
    joystick: Object.freeze({
      arriba:'AVANZAR', abajo:'RETROCEDER', izquierda:'GIRAR_IZQUIERDA', derecha:'GIRAR_DERECHA'
    }),
    joystickBrazo: Object.freeze({
      arriba:'DESCARGAR_PALA', abajo:'EXCAVAR', izquierda:'GIRAR_VEHICULO_IZQUIERDA', derecha:'GIRAR_VEHICULO_DERECHA'
    })
  });
  // Identificadores del catalogo actualmente validado en la exhibicion 4.3.
  // Para comprador, el codigo REAL se obtiene por nombre desde AWS/RDS.
  const codigos = Object.freeze({
    joystick: Object.freeze({arriba:1,abajo:2,izquierda:3,derecha:4}),
    joystickBrazo: Object.freeze({arriba:10,abajo:9,izquierda:11,derecha:12})
  });
  const pasosDemo = Object.freeze([
    Object.freeze({nombre:'AVANZAR',codigo:1,ms:180}),
    Object.freeze({nombre:'GIRAR_DERECHA',codigo:4,ms:180}),
    Object.freeze({nombre:'EXCAVAR',codigo:9,ms:180}),
    Object.freeze({nombre:'DESCARGAR_PALA',codigo:10,ms:180}),
    Object.freeze({nombre:'RETROCEDER',codigo:2,ms:180})
  ]);
  window.ARMOControlUnico43 = Object.freeze({direcciones,codigos,pasosDemo});
})();
