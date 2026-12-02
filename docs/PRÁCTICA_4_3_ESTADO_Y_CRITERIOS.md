# Práctica 4.3 — Estado de integración y criterios de entrega

Documento de trabajo alineado con la actividad del Tecnológico Nacional de México, campus Pachuca: **ampliar el mismo proyecto 4.1 CONTROL + 4.2 MONITOREO con 4.3 ADMINISTRACIÓN**. No sustituir las funcionalidades anteriores ni asumir contratos REST/WSS no inspeccionados.

## Entorno existente

| Pieza | Ubicación / contrato | Estado verificable |
|---|---|---|
| Frontend original (4.1/4.2/4.3) | [excavadora-armo-control](https://github.com/OscarM988/excavadora-armo-control), GitHub Pages | Publicado; vistas presentes en el código |
| CONTROL | `control.html` | Existe en el repositorio; validar operaciones reales antes de la entrega |
| MONITOREO | `monitoreo.html` | Existe en el repositorio; validar historial y conectividad |
| ADMINISTRACIÓN | `administracion.html` | Existe en el repositorio |
| Comprador / demos | `comprador.html`, `editor-demos.html` | Vistas presentes |
| Invitado | `invitado.html` | Vista presente; la operación física requiere reserva exclusiva y autorización del backend |
| API original FastAPI | EC2, loopback puerto 8000; dominio público bajo Caddy | Servicio reportado activo en EC2 |
| API 4.3 | EC2, loopback puerto 8005, `/v43/` por Caddy | Servicio reportado activo en EC2 |
| MySQL | Amazon RDS, accedido exclusivamente desde FastAPI | No validar su estado a partir del WSS del navegador |
| Receptor ESP8266 | Firmware original `WIFI.ino` como base funcional | La prueba temporal STOP_ONLY está cargada actualmente; NO es firmware final ni permite movimientos |

**Importante:** las dos API en Windows EC2 no se actualizan automáticamente cuando cambia GitHub Pages. El repositorio `vehiculo_iot_api` público no representa necesariamente la versión instalada en el servidor.

## Funciones y responsabilidades según el profesor

- **Administrador (empresa):** catálogo de modelos y unidades, clientes, inventario, asignaciones, demos empresariales, bitácora y permisos administrativos; su rol **no le concede automáticamente control físico** de unidades vendidas.
- **Usuario (comprador):** consulta, controla y monitorea exclusivamente sus unidades y gestiona demos propias. La API debe verificar el vehículo solicitado y la asignación real en RDS en cada operación.
- **Invitado (prospecto):** ve catálogo público y solo obtiene una sesión temporal sobre una **unidad comercialmente habilitada para exhibición**, con tiempo, comandos y reserva exclusivos. Nunca operar una unidad vendida solo porque la interfaz muestre un botón.

### Interpretación del flujo para el vehículo físico ID 1

**No son la misma operación:** cambiar el dueño comercial de la unidad y prestar temporalmente la unidad en exhibición. El código de invitado no cambia la titularidad de RDS. Un traspaso comercial tampoco es una confirmación de parada de motores.

1. Administrador consulta asignación real y estado de la reserva del vehículo 1.
2. Si existe `ADMIN-DEMO43` o reserva de otro operador, el cambio físico **permanece bloqueado**; no borrar `vehiculo_1.lock` ni inferir parada a partir de un ACK WSS.
3. La reasignación comercial utiliza la ruta real `POST /v43/admin/demo-fisica/cambiar` **solo si el backend permite la operación** y están cumplidas las condiciones de exclusividad y parada.
4. Una demostración de invitado requiere primero estado comercial de exhibición, autorización explícita, sesión temporal y revocación segura.
5. Los tres estados deben mostrarse por separado: **asignación comercial**, **reserva/autorización**, y **estado físico verificado**.

### Riesgos pendientes — no declararlos terminados

- El panel V15 permite **preseleccionar** compradores con bloqueo; eso no significa traspaso efectivo.
- En pruebas aisladas se desarrollaron alternativas para revocar/caducar sesiones, pero **no equivalen a validación de motores**.
- `STOP_ONLY` se cargó al ESP8266 durante la comprobación del enlace y no debe presentarse como el firmware definitivo de CONTROL.
- Un acuse WSS de que el ESP ordenó apagar sus salidas **no demuestra** parada mecánica. Debe verificarse un mecanismo independiente de parada y el control exclusivo antes de energizar motores.
- Conservar código, base de datos, procedimientos e historial anteriores; hacer copia y revisar DDL antes de migraciones. No publicar secretos.


## Traspaso solo comercial condicionado (pendiente de backend)

El frontend reconoce de forma estricta la señal booleana `traspaso_solo_comercial_habilitado: true` en la **respuesta autenticada** de `GET /v43/admin/demo-fisica/estado`. Si falta, es falsa, hay invitado activo o no hay reserva activa, esta opción **NO** se habilita.

Si el backend llega a ofrecerla, Administración solicita `POST /v43/admin/demo-fisica/traspaso-solo-comercial-bloqueado` con `id_asignacion_esperada` e `id_usuario_destino`. La respuesta debe indicar explícitamente `control_fisico_autorizado: false` y `bloqueo_retenido: true`. La interfaz no modifica el bloqueo ni envía comandos.

**Guardia adicional del frontend:** el panel nunca utiliza ya el endpoint heredado `POST /admin/demo-fisica/cambiar`, ni siquiera si AWS indica que la reserva está libre. Solo puede confirmar un traspaso mediante la ruta **exclusivamente comercial** y su habilitación explícita. Esto no sustituye cerrar las rutas antiguas en FastAPI ni verificar la seguridad entre ambas API.

**Estado al 2 de diciembre de 2026:** la señal y el endpoint se prepararon solamente en archivos de **staging en EC2**, sin desplegarlos ni activarlos. El frontend en GitHub Pages seguirá deshabilitando la transferencia cuando reporte `RESERVA ACTIVA`. No habilitar la variable `ARMO_43_TRASPASO_SOLO_COMERCIAL_ENABLED` sin comprobar los controles de los servicios 8000/8005 y el aislamiento físico. El firmware temporal STOP_ONLY no es el definitivo.

## Matriz P01–P17 para evidencia individual y cruzada

**Estado inicial de esta matriz:** *Por documentar*. La mera presencia de una vista, código o prueba simulada no es una evidencia de funcionamiento extremo a extremo en AWS/RDS/ESP8266.

| Caso | Prueba exigida | Estado de evidencia |
|---|---|---|
| P01 | Login Administrador | Por documentar |
| P02 | Alta de unidad | Por documentar |
| P03 | Alta de cliente | Por documentar |
| P04 | Asignación comercial | Por documentar |
| P05 | Aislamiento de comprador / vehículo ajeno | Por documentar |
| P06 | Control sobre unidad propia | Por documentar |
| P07 | WSS autorizado y actualización | Por documentar |
| P08 | Historial de máximo 10 individuales | Por documentar |
| P09 | Demo persistente con pasos ordenados | Por documentar |
| P10 | Ejecución y cancelación segura de demo | Por documentar |
| P11 | Sesión de invitado limitada en exhibición | Por documentar |
| P12 | Invitado rechazado en Administración | Por documentar |
| P13 | Vehículo ajeno rechazado (403 o política adecuada) | Por documentar |
| P14 | Reserva exclusiva, sin control simultáneo | Por documentar |
| P15 | Reconexión WSS + reconciliación REST | Por documentar |
| P16 | Responsive en móvil y escritorio | Por documentar |
| P17 | Auditoría de operaciones sensibles | Por documentar |

Para la entrega registrar fecha, actor, recurso, petición/respuesta (sin tokens), resultado **Correcto/Incorrecto/No ejecutado**, captura o log y explicación. En equipo de tres, cada alumno presenta y prueba **su propia plataforma**, rotando roles.

## Publicación/evidencias finales

- [Frontend público](https://oscarm988.github.io/excavadora-armo-control/)
- [Repositorio original del frontend](https://github.com/OscarM988/excavadora-armo-control)
- [Swagger API original](https://vehiculo-iot.duckdns.org/docs)
- Swagger de la API 4.3: validar la URL pública `/v43/docs` y los contratos desplegados antes de consignarlo como evidencia.
- Adjuntar inventario de RDS, diseño ER, respaldo y migraciones versionadas, datos históricos preservados, pruebas de control/autorización, matriz colaborativa, capturas de tres vistas, conclusiones y límites físicos.

Este documento describe el **estado conocido**, no aprueba despliegues. El proyecto no debe darse por terminado hasta comprobar los flujos con las API realmente instaladas.
