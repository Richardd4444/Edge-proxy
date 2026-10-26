# Contraste del enunciado y la propuesta

Fuente: `docs/pdf_print_job(6).pdf`, versión 1.0 del 2026-10-19, 16 páginas.
Propuesta: https://chatgpt.com/share/6ade6041-e3e8-83e9-afec-ab482bec88b1

## Dictamen

La arquitectura propuesta es afín al alcance obligatorio. Es una recomendación de arquitectura, no evidencia de cumplimiento. Go es válido y permite implementar proxy, Admin API y mock con un motor de reglas compartido. AWS + **Terraform** es obligatorio: CDK no sustituiría este entregable.

La sección 3 y la FAQ dan prioridad a Must/Should/Could. Hay contradicciones: rate limit distribuido y simulador aparecen como Should, pero son explícitos en 4.3, 4.6, 4.7 y A13. Se conservan para no incumplir la semántica obligatoria ni retirar pantallas existentes. Se excluyen despliegue gradual AppConfig, CI/CD, canarios, multi-región y agente operativo. Dashboards se entregan como parte de la operabilidad, aunque su representación como código es opcional.

| Obligación | Diseño/implementación | Evidencia necesaria |
|---|---|---|
| Proxy propio, IP IPv4/IPv6, path/método/herencia | Go, net/http, motor `internal/rules` | Unitarias y A01-A09 |
| 403, 429, cabeceras de cuota, política de fallo | Valkey con Lua atómico, reloj del servidor | Pruebas concurrentes y fallo real |
| Límite común entre instancias | Un contador compartido por regla y clave | A13; failover puede perder últimas escrituras por replicación asíncrona |
| IP no falsificable | ALB privado vía VPC Origin, cabecera CloudFront-Viewer-Address generada en borde | A15 real |
| Timeouts, retries idempotentes, circuit breaker, shutdown | Proxy Go | A14 y drenaje bajo carga |
| Recarga <=60s; válida; auditoría; rollback | DynamoDB transaccional + poll cada 10s + atomic.Pointer | A10/A11/A17 |
| Admin API autenticada y OpenAPI | HTTP API JWT Cognito + Go Lambda; grupos admin/viewer | Contrato, pruebas de autorización |
| UI existente publicada y conectada | Vite + Cognito PKCE + HTTP adapter; S3 privado + OAC | Login real y flujo publicar/rollback |
| Mock con latencia y fallos configurables | Contenedor Go, variables LATENCY_MS/TAIL_LATENCY_MS/ERROR_PERCENT | Carga nominal, ráfaga y resiliencia |
| Multi-AZ, recuperación y autoscaling | 2 tasks, 2 AZ, NAT por AZ, Valkey primario/réplica | Pérdida de tarea/AZ y métricas |
| Observabilidad completa básica | EMF, JSON, OTel/X-Ray, alarmas SNS | Correlación traza/log y alarmas |
| Terraform reutilizable, estado remoto bloqueado | módulo platform + bootstrap S3 con lockfile | fmt, validate, plan y apply |
| Carga y resultados | scripts + informe honesto | No sustituir mediciones por estimaciones |
| ADRs, amenazas, costos, IA y defensa | docs y MCP propio | Revisión y ejecución documentadas |

## Correcciones respecto al enlace

- Valkey **no está en serie entre proxy y upstream**: solo almacena los contadores. El proxy consulta Valkey y luego llama directamente al upstream.
- AppConfig no es obligatorio. DynamoDB distribuye versiones sin introducir un segundo almacén ni despliegue gradual.
- El mock comparte task con el proxy en la prueba; nunca se usa como dependencia de producción.
- Token bucket con burst 0 tiene capacidad `limit`, relleno `limit/window`. Permite cinco solicitudes inmediatas para A04; no equivale a una ventana deslizante estricta. La UI permite también `sliding_window`, implementado con sorted set atómico.
- La prioridad se aplica tras tipo de match y longitud del prefix. IP y rate limit se heredan por separado. IDs resuelven empates de patrones diferentes de forma determinista; patrones idénticos con métodos superpuestos se rechazan.
- Los objetivos p99 y 99,9% requieren mediciones; tener servicios AWS no demuestra esos objetivos.
- Escala 100x se documenta, no se construye.

## Contexto confirmado

Nivel de ayuda: alto. Región confirmada por el usuario: **us-east-2**. El perfil local apuntaba a us-east-1; las consultas allí fallaron por SCP. En us-east-2 funcionan DescribeAvailabilityZones y ListClusters. Plan FREE ACTIVE con USD 100 de créditos al consultar el 2026-10-25. No se cambia el plan ni las políticas organizacionales.
