# Edge Proxy en Go sobre AWS

Implementación de la propuesta contrastada con `docs/pdf_print_job(6).pdf`, limitada al alcance obligatorio. Dictamen, contradicciones del enunciado y recortes: [REQUIREMENTS](docs/architecture/REQUIREMENTS.md).

- Proxy Go propio en Fargate ARM64, reglas por path, IPv4/IPv6, rate limit compartido Valkey, hot reload y mock configurable.
- Admin API Go en Lambda + HTTP API con JWT Cognito; contrato compatible con el frontend existente en `web/admin-ui`.
- Terraform: dos AZ, ALB privado/CloudFront VPC Origin, DynamoDB, Valkey HA, Cognito, S3 privado, observabilidad y autoscaling.
- Sin dominio propio: HTTPS público mediante CloudFront; los saltos privados ALB/task son HTTP. Esta limitación se declara, no se presenta como TLS interno completo.

## Desarrollo y validación

```sh
go test -race ./internal/... ./services/...
go vet ./internal/... ./services/...
python3 -m unittest discover -s mcp -v
scripts/build.sh
cd web/admin-ui
npm ci
npm test
npm run build
```

Las pruebas de reglas y del contador usan servidores temporales locales; miniredis verifica Lua y concurrencia, no rendimiento de ElastiCache. El mock se ejecuta con `go run ./services/mockupstream`, puerto 8081. Variables: LATENCY_MS, TAIL_LATENCY_MS, ERROR_PERCENT. El proxy requiere CONFIG_TABLE, REDIS_ADDR, AWS_REGION, UPSTREAM_URL y TRUSTED_PROXY_CIDRS. Solo para Redis local sin TLS: REDIS_TLS=false. Admin API está destinada a Lambda con contexto JWT verificado, no a un servidor HTTP sin autenticación.

El frontend puede seguir ejecutándose en modo mock para desarrollo. Producción se configura desde outputs de Terraform con `scripts/connect-frontend.py`, usando HTTP API y Cognito, nunca autenticación mock.

## Desplegar y destruir

Seguir [procedimiento reproducible](scripts/deploy.md). Región confirmada: **us-east-2**. Separar bootstrap (estado/ECR) y plataforma. Revisar el plan guardado antes de apply. No guardar estado, tfvars, tokens ni passwords en Git. El rol humano ya existe; se crean roles de servicio limitados.

La configuración inicial es IP off, límite 100/min por IP y fail_closed. Es una configuración de arranque, no la configuración adecuada para una prueba de 50.000 req/min desde una sola IP. Publicar reglas de prueba y restaurarlas después.

## Entregables y límites

- [OpenAPI](docs/openapi.json), [diagramas](docs/architecture/DIAGRAMS.md), [ADRs](docs/adr/), [amenazas](docs/security/THREATS.md).
- [Carga](loadtest/README.md) y [resultados](loadtest/RESULTS.md): distinguir scripts preparados de mediciones ejecutadas.
- [Runbooks](observability/runbooks/operations.md), [costos](docs/cost/ESTIMATE.md), [IA](docs/ai/).
- Skills de revisión en `.claude/skills/edge-proxy-review` y `edge-terraform-review`; MCP propio en `mcp/server.py` (solo lectura).

Recortes de Should/Could: AppConfig gradual, CI/CD, canarios, multi-región y agente operativo. Se mantiene simulador y rate limit distribuido porque otras secciones los requieren explícitamente. UI calcula diferencias entre configs de versiones. No se demuestra 99,9% de disponibilidad mensual con una prueba corta. La exactitud del contador durante failover tiene la limitación de replicación asíncrona de Valkey.

No usar datos reales de empresa. La memoria adicional del agente está en [PROJECT-MEMORY](docs/ai/PROJECT-MEMORY.md); las reglas AWS existentes se conservan.
