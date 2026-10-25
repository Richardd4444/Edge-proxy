# Operación

- **Errors / 5xx / p99:** correlacionar request_id y trace_id; comparar ProxyDuration con UpstreamDuration; revisar spans y saturación de CPU/pool. Verificar upstream y timeouts antes de escalar. Un 504 no se reintenta ciegamente si el método no es idempotente.
- **StoreErrors:** comprobar salud/failover de Valkey, conectividad 6379 y TLS; identificar política fail_open/fail_closed activa. No cambiar a fail_open sin evaluar el efecto en protección. A12 requiere disparar la alarma, no solo ver un log.
- **ConfigReloadErrors o versión desfasada:** consultar /v1/status y versión publicada; revisar acceso DynamoDB y esquema. La última versión válida sigue activa. Hacer rollback auditado desde UI, confirmar todas las instancias antes de cinco minutos.
- **403/429:** distinguir campaña, ataque y regla incorrecta con Rule/Decision, sin añadir IP como dimensión. Usar simulador y cambios auditados. Las alarmas de umbral son iniciales, requieren ajuste con carga real.
- **Silencio / tareas no saludables:** revisar servicio ECS, eventos de despliegue, targets ALB y heartbeat. Nunca considerar ausencia de métricas como saludable. ECS repone tasks; no sustituye diagnóstico de un problema repetido.
- **Costo:** revisar AWS Settings > Billing para crédito/límite de gasto. La retención es siete días; logs permitidos ~1/256, trazas 1%, métricas agrupadas cada diez segundos. Para detener costos usar el destroy documentado después de decidir si conservar la demo.

SLO objetivo: 99,9% de disponibilidad mensual; presupuesto 43,2 minutos/30 días. Latencia propia p99 <=10 ms nominal y <=20 ms en ráfaga. Disponibilidad se calcula excluyendo rechazos de política 403/429; registrar claramente qué 5xx se incluyen. Alarmas de error y latencia son equivalentes básicos operativos, no un cálculo completo de burn rate.

Sin suscripción SNS no hay entrega a personas; inspeccionar la alarma en consola sirve como notificación simulada durante la prueba. Un correo real o integración requiere el destino del operador. No enviar mensajes de prueba a terceros sin autorización.
