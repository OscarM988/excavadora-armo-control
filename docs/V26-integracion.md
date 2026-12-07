# ARMO V26 — Integración de práctica 4.3
Estado: desarrollo en rama aislada. Base validada: 641f0cf664a4ccbcace247ab057b3bd557e6f6fb (V23.2C piloto).
El alcance es una propuesta de integración; no se ha recuperado la rúbrica oficial completa.

## Matriz de trabajo
| Módulo | Reutilización identificada | Pendiente de validar en EC2 |
|---|---|---|
| Vehículos | GET/POST /admin/unidades, PUT /admin/unidades/{id_unidad} en código de repositorio backend | Contrato desplegado, FK, ausencia de asignaciones/sesiones, límites de estado y auditoría; no crear un vehículo físico ficticio |
| Clientes | V23.2A/B/C piloto real | Política general de cuenta, revocación, concurrencia y alcance de asignaciones |
| Asignaciones | POST /admin/asignaciones y POST /admin/asignaciones/{id_asignacion}/finalizar en repositorio | Integridad, historial privado, exclusión de operación física; no transferir unidades reales durante desarrollo |
| Demostraciones | Rutas /demos de repositorio, consultas existentes | Separar edición de ejecución, permisos, validaciones y exclusión de movimientos físicos |
| Compradores | Login, mis-vehiculos, estado (API 4.3) | Historial seguro, autorización integral, WebSocket real; control físico permanece bloqueado hasta validación independiente |
| Invitados | Catálogo y demostración virtual | Reservas y reglas de acceso; exhibición física no habilitada sin validaciones independientes |
| Auditoría | Listado existente; IDs de registro, actor y recurso en SELECT de referencia | Verificar respuesta desplegada, no exponer credenciales |
| Entrega | GitHub Pages, AWS y RDS existentes | Pruebas integradas, móvil/escritorio sin scroll general, documentación y cotejo de rúbrica |

## Restricciones
No cambiar Caddy, DuckDNS, los 21 procedimientos almacenados, ni las tablas sin autorización específica. No ejecutar comandos físicos. No habilitar historial privado mientras no se resuelvan las condiciones de recuperación RDS e identidad de conexiones. Conservar piloto ID 6 inactivo sin asignaciones. No publicar ramas de desarrollo ni reiniciar servicios sin aprobación y condiciones físicas verificadas.

## Publicación
Una rama de integración y una revisión consolidada de cambios elegibles; mantener módulos y pruebas independientes. Si algún módulo no supera las pruebas, permanece bloqueado sin impedir entregar los demás. Las referencias al backend en GitHub son preliminares: EC2 es fuente de verdad de la versión desplegada.

## Publicación parcial del backend y web de consulta
EC2: 7/7 candidatos instalados, 7/7 respaldos, 2/2 servicios reiniciados, 10/10 rutas HTTP protegidas y 6/6 consultas previas/posteriores idénticas. Ruta /admin/unidades/elegibles autenticada 200 con lista vacía. No se ejecutaron escrituras reales. 242 comprobaciones aisladas/estructurales aprobadas (200 aisladas + 42 RDS), además de la validación de despliegue. Se habilita consulta administrativa de elegibilidad y lectura de demostraciones del comprador; pendiente validar en navegador con sesión real. UNIT_RELEASED, ASSIGNMENT_RELEASED y DEMO_DRAFT_RELEASED siguen false. No hay vehículo elegible. No modificar asignaciones existentes ni activar control físico, historial privado, reservas o edición de secuencias. Pilotos previos conservados. No es entrega completa de práctica 4.3.
