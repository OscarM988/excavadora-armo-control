# Parada lógica del comprador sin RDS — revisión, NO desplegar

La API 8005 de staging puede recibir un JWT de comprador válido y solicitar, exclusivamente para el vehículo 1, el código fijo **DETENER (13)** a la API 8000 sin consultar tablas de RDS. El receptor 8000 debe tener instalada la ruta autenticada `POST /internal/exhibicion43/detener`, que hoy **solo existe en staging**.

## Por qué hace falta

El módulo original `control-remoto-comprador.js` necesita `GET /usuario/mis-vehiculos` y `GET /usuario/vehiculos/1/comandos-permitidos` antes de habilitar el botón `btnDetener`. Si RDS falla, también se deshabilita ese botón. Este nuevo módulo crea una acción **independiente del catálogo** únicamente para solicitar DETENER, siempre bajo el JWT de comprador. Los joysticks, música, luz y demos no se habilitan mediante este módulo.

## Comportamiento

- El navegador usa el JWT que ya esté vigente en `sessionStorage['armo:cliente-sesion-43']`, **sin persistir otra copia**; el servidor valida firma, expiración, audiencia, emisor y scope comprador.
- Solo envía `POST /v43/usuario/vehiculos/1/ejecutar-comando` con `codigo_comando:13`, `duracion_ms:1` a la API 8005; no acepta ID ni códigos de comando del usuario.
- Requiere de la API 8005 una respuesta `orden_detener_publicada:true`, `confirmacion_fisica:false`, `rearme_autorizado:false`.
- Si se cancela la sesión o caduca el token, el botón se desactiva. Sin JWT vigente, no puede utilizarse; si RDS cae antes de iniciar sesión no crea una vía de autenticación independiente.
- Un resultado HTTP 200 **NO prueba que el ESP8266 haya recibido DETENER**: el WebSocket original cuenta también navegadores. Ni esta pantalla ni la API liberan `ADMIN-DEMO43`.
- **Esto no es un paro de emergencia físico ni sustituye desconectar la fuente de energía de los motores.**

## No fusionar ni activar

No fusionar este PR, ni instalar la guardia de comprador, ni rearmar el vehículo hasta verificar en staging que ambas API tengan las rutas y hashes auditados, validar regresiones y disponer de una estrategia real de rearme/seguridad física independiente. La ruta de STOP fijo todavía **no está operativa en producción**.
