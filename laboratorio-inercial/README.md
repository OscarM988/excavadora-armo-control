# ARMO 5.2 — Sensores inerciales
Laboratorio independiente, modo local solamente. Publicación prevista en GitHub Pages HTTPS. No modifica CONTROL ni activa hardware. No se envían lecturas crudas, ni comandos de movimiento. Se reutilizan los contratos de comprador de 5.1, con validación sin ejecución y WSS de observación. El servidor autoriza el vehículo 1; no se usan tokens de operador. La consulta de catálogo es evidencia indirecta de acceso a RDS.

## Uso
En Android Chrome o iOS Safari abre HTTPS, activa sensores mediante un toque y concede permisos cuando se soliciten. Si no llegan datos, usa simulador local. Coloca el teléfono casi horizontal, pantalla arriba, calibra inmóvil, espera 250 ms en neutral, mantén pulsado el botón y prueba un eje a la vez. Al soltar, ocultar o perder datos se desarma. El navegador puede no proporcionar aceleración sin gravedad: en tal caso no se detectan sacudidas. No se estima gravedad sin validar. La orientación de pantalla se normaliza mediante proyección de gravedad y se invalida la calibración cuando cambia. Alpha relativo circular; los signos requieren verificación física con el teléfono, no con actuadores.

## Módulos
sensor-manager.js permisos y listeners; orientation-engine.js proyección, filtro y clasificación; shake-engine.js primera fase y frenado; command-controller.js habilitación sostenida y pulsos locales; api-client.js catálogo y validación; ws-client.js observación; ui.js integración. El futuro CONTROL debe importar los motores y conectar un adaptador autorizado distinto del simulador, con watchdog físico independiente, STOP confirmado y autorización del servidor. No convertir la validación en ejecución ni utilizar el token de operador.
## Pruebas
tests.mjs contiene casos sintéticos ejecutables con node --experimental-default-type=module tests.mjs. Verificación en teléfono y WSS externo pendiente. No afirmar detención física. Revisar permisos iOS/Android y signos en ambas orientaciones. 

## V5.2b — Sensibilidad de pala
Umbral inicial 2.5 m/s² (ajustable de 2 a 12), reposo 120 ms, frenado opuesto en 40–500 ms, bloqueo 800 ms. Modo solo pala inhibe órdenes de orientación; mantiene la exigencia de neutral y habilitación sostenida. Los picos verticales y la fase de reconocimiento se muestran sin enviar muestras. Umbrales experimentales para simulación, no validados físicamente.
