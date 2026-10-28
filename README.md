# Edge Proxy en Go sobre AWS

Proxy inverso propio que decide cada petición con reglas de IP y rate limit (globales y por path) antes de reenviarla a la API real, con administración en caliente desde una UI. Implementa el alcance obligatorio de `docs/pdf_print_job(6).pdf`; contradicciones del enunciado y recortes en [REQUIREMENTS](docs/architecture/REQUIREMENTS.md).

```
Plano de datos    Cliente ─HTTPS─► CloudFront ─VPC Origin─► ALB interno ─► Fargate ARM64 ×2 (2 AZ)
                                                                            ├─ proxy :8080 ──► Valkey (contadores)
                                                                            ├─ mock  :8081 (upstream de prueba)
                                                                            └─ otel  ──► X-Ray
Plano de control  Operador ─► CloudFront (UI en S3) ─► Cognito (PKCE) ─► API Gateway (JWT) ─► Lambda ─► DynamoDB
                                                         cada proxy lee la versión activa cada 10 s ──┘
```

- Proxy Go: IP real solo desde `CloudFront-Viewer-Address`, precedencia exact > prefix más largo > glob > priority, herencia por dimensión, rate limit compartido (Lua atómico en Valkey), timeouts, reintentos idempotentes, circuit breaker y apagado ordenado.
- Admin API Go en Lambda: borrador, validación, publicación versionada y auditada, rollback, simulador y estado por instancia.
- Terraform: módulo `platform`, estado remoto con bloqueo, dos AZ, ALB privado, Valkey HA con TLS, observabilidad y autoscaling.
- Sin dominio propio: HTTPS al cliente vía CloudFront; los saltos VPC Origin → ALB → task son HTTP.

Evidencia medida en AWS: [VERIFICATION](docs/architecture/VERIFICATION.md) y [resultados de carga](loadtest/RESULTS.md).

## Requisitos

| Herramienta | Uso |
|---|---|
| Go 1.26 (toolchain go1.26.10, se descarga sola) | proxy, Admin API, mock, utilidades |
| Terraform >= 1.10 | infraestructura |
| Node.js 20+ y npm | UI y pruebas en navegador |
| Python 3 | configuración del frontend y MCP |
| AWS CLI con sesión (`aws login`) | credenciales; **sin llaves en el repo** |
| Librerías de Chromium (`sudo apt-get install -y libnss3 libnspr4 libasound2t64`) | pruebas en vivo con Playwright |

Región del proyecto: **us-east-2**. El perfil local puede apuntar a otra: exporta siempre `AWS_REGION=us-east-2`. No hace falta Docker: `scripts/image` construye y publica imágenes OCI.

## Desarrollo local

```sh
go test -race ./internal/... ./services/...     # reglas, proxy, contador (miniredis), Admin API
go vet ./internal/... ./services/...
go run golang.org/x/vuln/cmd/govulncheck@v1.1.4 ./...
python3 -m unittest discover -s mcp -v
cd web/admin-ui && npm ci && npm test && npm run build
```

- Mock: `go run ./services/mockupstream` (puerto 8081). Variables `LATENCY_MS`, `TAIL_LATENCY_MS`, `ERROR_PERCENT`.
- Proxy: requiere `CONFIG_TABLE`, `REDIS_ADDR`, `AWS_REGION`, `UPSTREAM_URL`, `TRUSTED_PROXY_CIDRS`; `REDIS_TLS=false` solo para Redis local.
- UI sin AWS: `cd web/admin-ui && cp .env.example .env.local && npm run dev` (modo mock, usuarios `admin` y `viewer`).
- La Admin API solo se ejecuta en Lambda detrás del autorizador JWT; no hay servidor HTTP local sin autenticación.

## Desplegar

Todos los comandos desde la raíz del repo con `export AWS_REGION=us-east-2`. Revisa cada plan antes de aplicarlo. Detalle y notas en [scripts/deploy.md](scripts/deploy.md).

**1. Compilar**

```sh
scripts/build.sh                       # build/proxy, build/mockupstream (ARM64), build/admin.zip
go build -o build/image ./scripts/image
```

**2. Bootstrap (una vez por cuenta): bucket de estado y repositorios ECR**

```sh
terraform -chdir=deploy/terraform/bootstrap init
terraform -chdir=deploy/terraform/bootstrap plan -out=bootstrap.tfplan
terraform -chdir=deploy/terraform/bootstrap apply bootstrap.tfplan
terraform -chdir=deploy/terraform/bootstrap output      # state_bucket y repositories
```

**3. Publicar imágenes** (tags inmutables: usa uno nuevo en cada cambio)

```sh
TAG=$(date +%Y%m%d)-v1
REG=<cuenta>.dkr.ecr.us-east-2.amazonaws.com
build/image build/proxy        $REG/edge-proxy:$TAG
build/image build/mockupstream $REG/edge-mock:$TAG
```

Antes de seguir, confirma que el tag existe: `aws ecr describe-images --repository-name edge-proxy --image-ids imageTag=$TAG`. Si falta, ECS no puede arrancar las tareas nuevas (`CannotPullContainerError`) y el despliegue se queda atascado con las tareas antiguas.

**4. Configurar Terraform** (ambos archivos están en `.gitignore`)

`deploy/terraform/backend.hcl`:

```hcl
bucket       = "<state_bucket del bootstrap>"
key          = "dev/terraform.tfstate"
region       = "us-east-2"
encrypt      = true
use_lockfile = true
```

`deploy/terraform/deployment.tfvars`:

```hcl
region      = "us-east-2"
environment = "dev"                 # dev o prod; nombra todos los recursos edge-<env>
image_tag   = "<TAG>"
admin_zip   = "../../build/admin.zip"
proxy_image = "<cuenta>.dkr.ecr.us-east-2.amazonaws.com/edge-proxy"
mock_image  = "<cuenta>.dkr.ecr.us-east-2.amazonaws.com/edge-mock"
# upstream_url = "https://api.real"   # por defecto, el mock local de la tarea
# mock_latency_ms = 120  mock_tail_latency_ms = 800  mock_error_percent = 0
```

**5. Desplegar la plataforma**

```sh
terraform -chdir=deploy/terraform init -backend-config=backend.hcl
terraform -chdir=deploy/terraform plan -var-file=deployment.tfvars -out=deployment.tfplan
terraform -chdir=deploy/terraform show -json deployment.tfplan | python3 scripts/check-plan.py
terraform -chdir=deploy/terraform apply deployment.tfplan
```

`check-plan.py` falla si el plan borra recursos, expone tareas o ALB, deja rutas de la Admin API sin JWT (salvo el preflight `OPTIONS`), hace público S3 o desactiva HA/TLS en Valkey.

**6. Publicar la UI** (necesita los outputs del paso 5; Terraform sube `web/admin-ui/dist`)

```sh
terraform -chdir=deploy/terraform output -json | python3 scripts/connect-frontend.py
(cd web/admin-ui && npm ci && npm run build)
terraform -chdir=deploy/terraform plan -var-file=deployment.tfvars -out=ui.tfplan
terraform -chdir=deploy/terraform apply ui.tfplan
terraform -chdir=deploy/terraform output    # proxy_url y la URL de la UI en frontend_config
```

`index.html` se sirve con `no-cache`, así que no hace falta invalidar CloudFront.

**7. Crear operadores** (registro público desactivado; Cognito envía la invitación por correo)

```sh
POOL=$(aws cognito-idp list-user-pools --max-results 10 --query "UserPools[?Name=='edge-dev-admin'].Id" --output text)
aws cognito-idp admin-create-user --user-pool-id $POOL --username persona@ejemplo.com \
  --user-attributes Name=email,Value=persona@ejemplo.com Name=email_verified,Value=true
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username persona@ejemplo.com --group-name edge-admin   # o edge-viewer
```

Solo invita a personas que lo hayan autorizado. Nunca fijes ni compartas su contraseña.

**8. Verificar el despliegue**

```sh
curl -i $(terraform -chdir=deploy/terraform output -raw proxy_url)/products   # 200 con X-RateLimit-* y X-Request-Id
```

Después ejecuta las pruebas en vivo (ver *Probar en AWS*). Un `apply` correcto no demuestra que el sistema funcione.

## Usar

**Plano de datos.** Envía el tráfico a `proxy_url`. Respuestas: 403 (IP denegada), 429 con `Retry-After` y `X-RateLimit-Limit/Remaining/Reset`, 502/504 (fallo del upstream), 413 (cuerpo > 1 MiB). Cada respuesta lleva `X-Request-Id`; si envías `traceparent`, la traza continúa hasta el upstream. Configuración inicial: IP `off`, 100 peticiones/min por IP, `fail_closed`.

**Administración** (URL de la UI en `frontend_config.VITE_COGNITO_REDIRECT_URI`, sin `/auth/callback`):

| Pantalla | Para qué |
|---|---|
| Reglas | Ver la global y las reglas por path en orden de precedencia; crear, editar, eliminar. Cada dimensión puede heredar de la global |
| Simulador | Probar IP + método + path + cabeceras contra la versión activa o el borrador, sin consumir contadores |
| Versiones | Diferencias, publicar con comentario y rollback (crea una versión nueva auditada) |
| Estado | Versión cargada por instancia y req/min, 403 y 429 recientes |

Los cambios se editan en un borrador y solo afectan al tráfico al publicar. Una configuración inválida devuelve 422 y nunca sustituye a la activa. La publicación llega a todas las instancias en ≤ 10 s. `edge-viewer` solo puede leer y simular.

**API y MCP.** Contrato en [OpenAPI](docs/openapi.json); todas las rutas exigen un access token de Cognito. El MCP de solo lectura (`get_active_rules`, `simulate_request`) inicia sesión por su cuenta con un usuario y contraseña y renueva el token solo, así que se puede conectar en cualquier momento sin navegador.

Conectar el MCP (evaluadores). Requiere Python 3 y este repositorio; `EDGE_ADMIN_URL` y `EDGE_COGNITO_CLIENT_ID` salen de `terraform output mcp_config`, y usuario y contraseña se entregan por un canal aparte:

```sh
claude mcp add edge-readonly --scope local \
  --env EDGE_ADMIN_URL=<mcp_config.EDGE_ADMIN_URL> \
  --env EDGE_COGNITO_CLIENT_ID=<mcp_config.EDGE_COGNITO_CLIENT_ID> \
  --env EDGE_USERNAME=<usuario> --env EDGE_PASSWORD=<contraseña> \
  -- python3 <ruta>/mcp/server.py
```

Después, `/mcp` en Claude Code debe mostrar `edge-readonly` conectado; prueba con "¿Qué reglas están activas?" o "¿Qué pasa si 1.2.3.4 hace POST a /auth/login?". `--scope local` deja las credenciales en la configuración del usuario, fuera del repositorio. Para otros clientes MCP (Claude Desktop, etc.) usa el mismo comando y las mismas cuatro variables. `EDGE_ACCESS_TOKEN=<token>` sigue funcionando en lugar de usuario y contraseña, con un token de 1 hora.

Crear un acceso por evaluador (operador). Contraseña permanente para que no haya cambio obligatorio en el primer login; el MCP no puede responder a ese desafío:

```sh
aws cognito-idp admin-create-user --region us-east-2 --user-pool-id <pool> --username <correo> \
  --message-action SUPPRESS --user-attributes Name=email,Value=<correo> Name=email_verified,Value=true
aws cognito-idp admin-set-user-password --region us-east-2 --user-pool-id <pool> --username <correo> --password '<contraseña>' --permanent
aws cognito-idp admin-add-user-to-group --region us-east-2 --user-pool-id <pool> --username <correo> --group-name edge-viewer
```

El client `edge-<env>-mcp` es de solo lectura en la Admin API aunque el usuario sea `edge-admin`: el login por contraseña no pasa por PKCE. Al terminar la evaluación, `aws cognito-idp admin-delete-user` con el mismo pool y correo. El MCP solo necesita Cognito, API Gateway, Lambda y DynamoDB: el entorno debe seguir desplegado mientras se evalúa.

**Operación.** CloudWatch (us-east-2): dashboard `edge-<env>`, alarmas `edge-<env>-*` (Errors, StoreErrors, ConfigReloadErrors, BlockedIP, RateLimited, proxy-p99, unhealthy-targets, heartbeat-missing) y namespace `EdgeProxy`. `ProxyDuration` es la latencia propia y `UpstreamDuration` la del upstream. Trazas en X-Ray, logs JSON en `/edge/<env>` con `request_id` y `trace_id`. Qué hacer ante cada alarma: [runbook](observability/runbooks/operations.md). Las alarmas publican en SNS `edge-<env>-alerts`, que no tiene suscriptores: añade el destino del operador si quieres recibir avisos.

## Probar en AWS

```sh
go build -o build/live-check ./scripts/live-check && go build -o build/load ./scripts/load
export AWS_REGION=us-east-2 EDGE_USER_POOL=<pool> PROXY_URL=<proxy_url> \
       EDGE_UI_URL=<url UI> EDGE_API_URL=<VITE_API_BASE_URL>
```

| Prueba | Comando | Duración |
|---|---|---|
| UI real (admin y viewer, CORS incluido) | `build/live-check` | ~2 min |
| Aceptación A01–A13, A15, A17 | `EDGE_CHECK_SCRIPT=scripts/live-check/acceptance.mjs EDGE_CHECK_ROLES=admin EDGE_CLIENT_IP=$(curl -s -4 https://checkip.amazonaws.com) build/live-check` | ~3 min |
| Carga nominal, ráfaga y estrés | `EDGE_CHECK_ROLES=admin EDGE_LOAD_TEST=true build/live-check` | ~17 min |

Cada ejecución crea un usuario Cognito temporal sin enviar correo y lo borra al terminar. Las pruebas que cambian reglas publican versiones auditadas y hacen rollback al final. Fallos (A12, A14, tarea eliminada) y lectura de resultados: [loadtest/README](loadtest/README.md).

## Destruir

```sh
terraform -chdir=deploy/terraform plan -destroy -var-file=deployment.tfvars -out=destroy.tfplan
terraform -chdir=deploy/terraform apply destroy.tfplan
```

Terraform borra los objetos de la UI que subió. Si el destroy falla porque el bucket `edge-<env>-ui-<cuenta>` no está vacío (ficheros subidos a mano), vacía **solo ese bucket** y repite; nunca vacíes el bucket de estado. El bootstrap (estado y ECR) queda: cuesta céntimos y permite recrear el entorno en ~25 min. Destrúyelo solo si no vas a volver a desplegar, y después de decidir si conservas el estado.

**Costo:** el entorno encendido cuesta ~5 USD/día sin tráfico (2 NAT Gateways, 2 tareas Fargate, 2 nodos Valkey, ALB). En el plan Free de AWS se descuenta de los créditos, y al agotarse la cuenta se cierra. Consulta el saldo en AWS Settings > Billing. Estimación detallada: [costos](docs/cost/ESTIMATE.md).

## Entregables y límites

- [OpenAPI](docs/openapi.json), [diagramas](docs/architecture/DIAGRAMS.md), [ADRs](docs/adr/), [amenazas](docs/security/THREATS.md), [runbooks](observability/runbooks/operations.md), [costos](docs/cost/ESTIMATE.md), [IA](docs/ai/).
- Skills de revisión en `.claude/skills/edge-proxy-review` y `edge-terraform-review`; MCP propio en `mcp/server.py`.

Recortes de Should/Could: AppConfig gradual, CI/CD, canarios, multi-región y agente operativo; el escaneo de imágenes y dependencias es manual (`govulncheck`). Se mantienen el simulador y el rate limit distribuido porque otras secciones los requieren. No demostrado: 99,9 % mensual, pérdida de una AZ completa y autoscaling bajo carga. Durante un failover de Valkey la replicación asíncrona puede perder conteos recientes.

No usar datos reales de empresa. Memoria del agente: [PROJECT-MEMORY](docs/ai/PROJECT-MEMORY.md).
