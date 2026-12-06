# ARMO · Control de excavadora

Aplicación estática para el vehículo 1. HTML5, Bootstrap 5.3.3 local, CSS y módulos ES nativos. La interfaz trabaja con la API original de FastAPI. El módulo de control manual está implementado. La ejecución y cancelación de DEMO tienen una condición de habilitación pendiente en el servidor.

## Instalación en Windows

En la terminal de la carpeta vacía excavadora-armo-desde-cero, comprueba la rama con `git status --short --branch`. Extrae el ZIP en esa carpeta. index.html debe quedar junto al archivo .git. Ejecuta `py -m http.server 8080 --bind 127.0.0.1` y abre http://127.0.0.1:8080/. Sirve los módulos por HTTP. La copia revisada del backend solo permite el origen https://oscarm988.github.io en CORS. La vista local carga, pero REST desde localhost puede quedar bloqueado por el navegador. Para probar REST local usa un entorno de pruebas cuyo CORS ya autorice ese origen. Los archivos públicos nunca contienen claves ni JWT.

## Archivos y responsabilidades

    index.html                  Estructura, controles, sesión y pie
    .nojekyll                   Publicación estática en Pages
    assets/armo.svg             Marca e icono de pestaña
    assets/bootstrap.min.css    Bootstrap distribuido con su aviso de licencia
    assets/control.css          Disposición adaptable, contrastes y estados
    src/config.js               Destino y rutas públicas, vehículo y condición DEMO
    src/api.js                  Sesión en memoria, Fetch, timeout, contratos y errores
    src/catalog.js              Validación de identidad, catálogo y filas activas
    src/control.js              Arbitraje de movimientos manuales y DETENER
    src/joystick.js             Dirección, zona neutral, puntero, teclado y pérdida de foco
    src/socket.js               WSS por vehículo, reconexión y validación de mensajes
    src/main.js                 Vista, eventos, selección de DEMO e indicadores
    tests/control.mjs           Regresiones del servicio de control con promesas controladas
    docs/pruebas.md             Pruebas de aceptación y validación en Pages

## Arquitectura y flujo

1. El cliente de lectura comprueba GET / y carga catálogos de comandos y DEMO. El catálogo activo del vehículo determina los botones. El selector permite consultar las secuencias aun con la ejecución bloqueada.
2. El operador entra mediante POST /auth/login. El servicio HTTP mantiene el bearer temporal en memoria. Al recargar o cerrar sesión se pierde. La API autoriza cada escritura.
3. Joystick, teclado y botones pasan por el mismo árbitro y cliente. Solo se permite una escritura ordinaria en vuelo. Al cambiar de dirección se conserva la intención más reciente. Volver a neutral descarta esa intención y solicita DETENER. Pulsar DETENER mientras hay una orden en vuelo envía STOP de inmediato y lo reafirma una vez al terminar aquella solicitud. Un error deja bloqueados los movimientos ordinarios. No hay reintentos automáticos de movimiento.
4. WSS se abre por separado. Cada apertura vuelve a consultar el estado DEMO. Los eventos actualizan la vista mediante texto. El servidor ejecuta la secuencia y decide su temporización e historial.
5. AWS se comprueba cada 25 segundos mediante GET / y estado activo. Ese resultado indica disponibilidad de la entrada de la API. Las 21 operaciones no se prueban individualmente. WSS sigue los eventos del socket con reconexión espaciada; RDS permanece Sin verificar hasta incorporar un diagnóstico explícito que distinga fallo de base de datos y fallo de transporte.

## Contrato utilizado

Origen REST https://vehiculo-iot.duckdns.org y socket wss://vehiculo-iot.duckdns.org/ws/vehiculo/1. Para cambiar de instalación, revisa src/config.js y los destinos connect-src de index.html. Para cambiar de vehículo revisa también las rutas, el catálogo y la identidad visual. Mantén los métodos y decodificadores en api.js. Una ruta GET de comandos o DEMO puede retornar una lista; la muestra serializada con PowerShell contenía value y Count. Se admiten ambas formas.

| Operación | Método y ruta | Campos o criterio |
|---|---|---|
| API | GET / | estado igual a activo |
| Sesión | POST /auth/login | usuario, contrasena → access_token, token_type, expires_in |
| Catálogo | GET /comandos/vehiculo/1 | id_vehiculo, id_comando, nombre, codigo, activo |
| Manual y STOP | POST /estado/movimiento | id_vehiculo, id_comando → persistido e identidad coincidente |
| Secuencias | GET /demos/vehiculo/1 | id_demo, id_vehiculo, nombre, activo |
| Ejecutar | POST /demos/ejecutar | id_vehiculo, id_demo |
| Cancelar | POST /demos/cancelar/1 | Sin cuerpo; cancelando indica solicitud recibida |
| Reconciliar | GET /demos/ejecucion/1 | id_vehiculo y estado |
| Pasos de referencia para prueba | GET /demos/{id_demo}/movimientos | Orden previsto para comparación externa |

Las direcciones verificadas son AVANZAR, RETROCEDER, GIRAR_IZQUIERDA y GIRAR_DERECHA. Los giros mediante orugas son dos acciones distintas. El catálogo confirma siete acciones secundarias y DETENER con identificador y código 13. DEMO (8) se representa mediante el selector y la operación dedicada del servidor. No se envía como movimiento individual. No se inventan ángulos de giro. La API registra órdenes; no hay telemetría de ejecución física en esta aplicación.

## Condición pendiente para DEMO y limitaciones de control

En app/services/demo_service.py del commit f88d23e, la salida por cancelación o error llama a ejecutar_movimiento_demo(id_vehiculo, 9). En el catálogo vigente 9 significa EXCAVAR y 13 significa DETENER. El esquema OpenAPI no expone la implementación de EC2. Por ello demoStopVerified inicia en false. Mantén esa configuración hasta que el responsable contraste el código desplegado y compruebe en un entorno aislado que la cancelación **y el error** seleccionan el DETENER activo del vehículo. Tras la comprobación, habilita esa opción y ejecuta las pruebas de DEMO en aislamiento antes de publicar la función. No ejecutes la cancelación real para descubrir qué comando usa.

Un timeout puede ocurrir después de que el servidor reciba una orden. El navegador no garantiza el orden final en el servidor, la entrega durante cierre de pestaña ni una parada física. Ante resultado incierto usa DETENER y verifica externamente el estado antes de recargar y rearmar. La exclusión del cliente es por pestaña; la exclusión entre múltiples operadores y un watchdog físico requieren soporte del backend/dispositivo. Para esta práctica se mantiene desconectado el ESP.

## GitHub Pages

1. Desde la carpeta nueva revisa git status. Añade únicamente los archivos de la entrega y haz un commit en armo-desde-cero. Mensaje sugerido: «Crear control web ARMO con catálogo verificado y parada prioritaria». Otro commit, después de las pruebas de campo, puede documentar resultados reales.
2. Cuando decidas publicar, sube esa rama con `git push -u origin armo-desde-cero`. En Settings → Pages selecciona Deploy from a branch, armo-desde-cero y /(root). Cambiar esa fuente reemplaza el sitio visible del repositorio. No requiere eliminar main, modificar Caddy ni cambiar DuckDNS.
3. Abre https://oscarm988.github.io/excavadora-armo-control/ después de que termine el despliegue. Verifica origen HTTPS, rutas relativas, favicon y créditos según docs/pruebas.md. Si aparece la web anterior, comprueba en un perfil nuevo y revisa si el service worker del sitio antiguo controla la subruta.
4. Para revertir la publicación selecciona la fuente anterior en Pages. Para actualizar Bootstrap conserva su aviso MIT y usa una distribución publicada del proyecto.

Fuentes: [backend](https://github.com/OscarM988/vehiculo_iot_api/tree/f88d23e/app), [servicio de DEMO](https://github.com/OscarM988/vehiculo_iot_api/blob/f88d23e/app/services/demo_service.py), [Bootstrap 5.3.3](https://github.com/twbs/bootstrap/releases/tag/v5.3.3).

## Distribución en una pantalla

Dirección, Acciones, DEMO y Sesión comparten el área central. Los indicadores, DETENER y los créditos permanecen visibles al cambiar de vista. src/views.js maneja esta navegación local. En teléfonos horizontales los indicadores pasan a una columna lateral. En tamaños extremos o con ampliación de texto se prioriza el acceso al contenido.

## Consola de dos joysticks

La vista Control reúne Dirección, los cuatro extras y Brazo. El botón DETENER queda bajo los extras y se mantiene accesible en las demás vistas. Solo un joystick adquiere el control por gesto. Ambos usan el mismo servicio manual. El mapeo del panel derecho conserva el del frontend original: arriba DESCARGAR_PALA, abajo EXCAVAR, izquierda y derecha GIRAR_VEHICULO_IZQUIERDA y GIRAR_VEHICULO_DERECHA. La tarjeta DEMO abre el selector; su ejecución sigue condicionada a la validación del servidor.
