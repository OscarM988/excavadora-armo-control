# Pruebas de aceptación

## Resultados de construcción

Ejecutados con Node y Chromium headless contra una subruta local, con todas las conexiones a REST y WSS interceptadas por el ensayo. La prueba del servicio se repite con Node 22.11+ mediante `node --experimental-default-type=module tests/control.mjs` en Node 22.11, o `node tests/control.mjs` en versiones actuales con detección ESM. No se requiere Node para servir la página.

- El catálogo rechaza un DETENER con ID 9 y nombres duplicados.
- Un movimiento pendiente y dos clics en DETENER descartan el giro en cola, comparten la parada en curso y reafirman STOP tras la orden anterior. Un timeout bloquea nuevas órdenes ordinarias.
- En Chromium, las escrituras simuladas fueron 1, 13, 7, 4, 13 al probar teclado, luces y arrastre con mouse. El navegador reconectó tras cerrar el socket simulado.
- Se comprobó ausencia de desbordamiento horizontal a 320×600, 740×360, 768×1024 y 1280×800, carga del favicon en subruta, crédito en footer y ausencia de excepciones JavaScript durante ese recorrido.
## Resultados en GitHub Pages y EC2

| Comprobación | Resultado observado |
|---|---|
| Sesión y conectividad | Login del operador desde Pages, WSS en línea y respuesta de GET /. RDS aparece como Sin verificar porque no hay un diagnóstico dedicado configurado. |
| Control manual | Dirección produjo AVANZAR (1) y DETENER (13). Brazo produjo EXCAVAR (9) y DETENER (13). El observador WSS recibió movimientos individuales del vehículo 1. |
| Extras | Música, velocidad, luces y DETENER produjeron 5 → 6 → 7 → 13. Los registros individuales 3024 a 3027 coinciden con esos eventos. |
| DEMO principal | Se observó el paso 8 con DETENER (13), seguido de demo_finalizado. En otra ejecución, cancelar desde la web produjo demo_cancelado con detener_registrado verdadero. |
| Historial | Los diez identificadores 3027 a 3018 fueron iguales antes y después de la prueba. Se observaron cero entradas individuales nuevas. |
| Móvil y firmware | El operador confirmó la disposición en ambas orientaciones. El monitor serie del ESP8266 mostró WSS conectado y bloqueo local tras X. La respuesta física de actuadores sigue pendiente. |

## Recorrido manual en un entorno autorizado sin hardware conectado

1. Abre la página. Verifica que los tres indicadores se lean por separado. WSS pasa de Conectando a En línea al abrir. AWS comprueba GET /; RDS dice Sin verificar. Revisa en Red que no haya escrituras antes de una acción explícita.
2. Inicia sesión con una cuenta de operador. Con una contraseña incorrecta debe aparecer un error y las escrituras deben seguir deshabilitadas. Revisa que el JWT no aparezca en URL, almacenamiento local ni consola. No compartas capturas de cabeceras o credenciales.
3. Arrastra desde el centro hacia adelante y mantén el dedo un segundo. En Red debe aparecer una transición a ID 1, sin POST por fotograma. Cambia a derecha y regresa al centro. Comprueba 4 y 13. Al soltar o perder captura se solicita parada. Si hay una solicitud en vuelo se admite la reafirmación documentada. Repite en teclado con foco en el joystick, comprueba Tab, flechas, pérdida de foco y segundo dedo ignorado.
4. Comprueba música 5, velocidad 6, luz 7, excavar 9, descargar 10 y orugas 11/12. Solo deben aparecer las acciones activas del catálogo. DETENER siempre solicita 13. El mensaje de aceptación corresponde al registro HTTP.
5. Simula latencia, espera un movimiento pendiente, cambia de dirección y pulsa DETENER. Confirma que la dirección en cola se descarta. Simula timeout en un movimiento, una respuesta corrupta y 401 con datos de prueba. El resultado incierto bloquea nuevas órdenes. Los POST ordinarios no se reintentan automáticamente. Confirma estado externamente antes de recargar y volver a operar.
6. Desconecta WSS en un entorno de pruebas. Verifica Desconectado, Reconectando y En línea al restablecer conexión; comprueba que se reconcilia el estado DEMO. Interrumpe el acceso HTTP por separado y espera un ciclo (25 s más timeout). AWS debe indicar No disponible ante fallo de la comprobación desde el navegador. RDS sigue Sin verificar. Una pérdida del acceso del cliente tampoco prueba una caída global de AWS.
7. Cambia entre vertical y horizontal. Comprueba ausencia de scroll horizontal, foco visible, espacio para pulsar botones y créditos debajo del formulario. Prueba zoom al 200 %. Verifica que el navegador conserve el desplazamiento fuera del joystick.
8. En Pages abre la subruta publicada en un perfil limpio. En Red comprueba 200 y tipo de contenido adecuado para index, módulos, CSS y assets/armo.svg. Comprueba el favicon en la pestaña y el nombre completo y año en footer. Repite con un perfil que haya usado la versión anterior para detectar caché o service worker antiguo.

## Evidencia WSS independiente en Postman

1. Crea una conexión WebSocket a wss://vehiculo-iot.duckdns.org/ws/vehiculo/1. Pulsa Connect y conserva la hora del evento estado_inicial. Abre el frontend en otra ventana. Deben existir dos sesiones independientes.
2. Con el entorno autorizado y aislado, inicia sesión en el frontend. Enfoca el joystick, pulsa brevemente flecha arriba y suelta. Correlaciona los POST /estado/movimiento con tipo movimiento_individual, id_vehiculo 1, movimiento.id_comando, movimiento.codigo y fecha_hora en Postman. Para AVANZAR espera 1; para DETENER espera 13. La respuesta HTTP y la notificación pueden llegar al navegador en diferente orden.
3. Verifica que se cargan las DEMO reales. Con sesión activa y el vehículo disponible, Iniciar queda habilitado. Cancelar se habilita durante la ejecución. Puedes contrastar GET /demos/{id_demo}/movimientos con la selección sin ejecutar la secuencia.
4. Con las salidas físicas desconectadas y la parada local activa, consulta los pasos del ID seleccionado y cuenta N. Pulsa Iniciar una vez. Observa demo_iniciado, exactamente N eventos demo_movimiento ordenados y demo_finalizado. Compara id_demo, orden, duracion_ms y pausa_ms. El frontend no debe escribir un movimiento por cada paso. Comprueba la regla de historial con una lectura autorizada antes y después; los eventos WSS por sí solos no prueban lo guardado en RDS.
5. En una segunda corrida aislada, cancela antes del último paso. Espera cancelando en HTTP y demo_cancelado o reconciliación en GET /demos/ejecucion/1. Un intento fallido debe mostrar error. Ninguna prueba debe interpretar el acuse de la API como ejecución física.

## Checklist antes de habilitar control público

- [x] Revisar el catálogo y confirmar ID, código, vehículo y significado de DETENER.
- [x] Confirmar que el despliegue autoriza el origen exacto de Pages y las cabeceras Authorization y Content-Type. CORS regula el acceso del navegador; FastAPI verifica los permisos.
- [ ] Comprobar HTTPS, WSS, CSP y ausencia de secretos en Git, URLs y almacenamiento del navegador.
- [ ] Probar respuestas inválidas, expiración de sesión, indisponibilidad, liberación del puntero y cambio de pestaña.
- [ ] Verificar acciones por teclado, objetivos táctiles, estados legibles y foco.
- [x] Verificar la selección de DETENER en cancelación y error con el servicio simulado y confirmar una cancelación real en EC2.
- [ ] Verificar favicon, créditos, módulo JS, rutas relativas y caché de la versión anterior en el sitio publicado.

Revisión de pantalla completa: con Chromium y catálogo simulado cargado se comprobaron las cuatro vistas a 320×568, 360×640, 390×844, 568×320, 667×375, 844×390, 768×1024, 1366×768 y 1920×1080. En las 36 combinaciones el documento cabía en ambos ejes.

## Monitoreo 4.2 en pantallas móviles

La prueba se realizó en la aplicación publicada en GitHub Pages con la emulación de dispositivos de Chrome DevTools. El historial contenía diez movimientos individuales.

| Ancho × alto | Orientación | Desbordamiento horizontal | Desbordamiento vertical |
|---|---|---|---|
| 390 × 844 px | Vertical | 0 px | 0 px |
| 844 × 390 px | Horizontal | 0 px | 0 px |
| 956 × 440 px | Horizontal | 0 px | 0 px |

En las tres dimensiones quedaron visibles las diez filas con su fecha y hora, el botón DETENER y el pie de página.

### Cómo repetir la prueba

1. Abrir la aplicación publicada y seleccionar Monitoreo.
2. Abrir Chrome DevTools y activar la barra de dispositivos en modo Responsive.
3. Introducir cada par de dimensiones de la tabla y comprobar que la fila 10, el botón DETENER y el pie de página estén visibles.
4. En la consola de Chrome, evaluar `document.documentElement.scrollWidth - document.documentElement.clientWidth` para medir el desbordamiento horizontal.
5. Evaluar `document.documentElement.scrollHeight - document.documentElement.clientHeight` para medir el vertical. El resultado esperado en ambas mediciones es 0.