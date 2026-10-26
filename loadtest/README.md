# Carga y resiliencia

Pruebas contra el entorno desplegado, por el camino completo CloudFront → ALB → proxy → mock. Resultados medidos: [RESULTS.md](RESULTS.md). Un script preparado no es evidencia: solo cuenta lo que se ha ejecutado y registrado.

## Antes de empezar

La regla global inicial permite 100 peticiones/min por IP. Con un único generador, casi todo el tráfico recibiría 429 y se mediría el rate limit, no la capacidad. Hay que subir el límite antes y restaurarlo después. El método recomendado lo hace solo, con versiones auditadas.

Desde la raíz del repo, con sesión AWS activa:

```sh
go build -o build/live-check ./scripts/live-check
go build -o build/load ./scripts/load
export AWS_REGION=us-east-2
export EDGE_USER_POOL=<id del pool edge-<env>-admin>
export EDGE_UI_URL=<URL de la UI>
export EDGE_API_URL=<frontend_config.VITE_API_BASE_URL>
export PROXY_URL=<terraform output -raw proxy_url>
```

Chromium headless necesita `libnss3 libnspr4 libasound2t64`.

## Carga (recomendado: `scripts/load` orquestado)

```sh
EDGE_CHECK_ROLES=admin EDGE_LOAD_TEST=true build/live-check
```

1. Crea un usuario Cognito temporal (sin correo) e inicia sesión en Chromium.
2. Publica la versión actual con límite global 1.000.000/min y espera a que **todas** las instancias la carguen.
3. Ejecuta `build/load` (tasa de llegada constante, `GET /products`).
4. Hace rollback a la versión previa y borra el usuario.

| Perfil | Tasa | Duración |
|---|---|---|
| nominal | 5.000/min | 2 min |
| burst | 50.000/min | 10 min |
| stress-90k | 90.000/min | 2 min |
| stress-150k | 150.000/min | 2 min |

Variantes: `SMOKE_ONLY=true` (300/min, 10 s, para ensayar) y `LOAD_PROFILE=task-loss` (20.000/min, 4 min).

Resultado: `loadtest/live-results.json` con enviadas, `dropped` (el cliente no dio abasto), códigos y p50/p95/p99 del cliente. Cambia el nombre del archivo antes de otra ejecución para no sobrescribirlo.

## Alternativa: k6

```sh
PROXY_URL=... MODE=nominal k6 run loadtest/edge.js   # también MODE=burst y MODE=stress
```

Antes de lanzarlo, sube el límite global desde la UI, publícalo y confirma la versión en Estado. Al terminar, haz rollback desde Versiones. El resumen se guarda en `loadtest/results.json`.

## Fallos

Restaura cada condición al terminar y confirma con `terraform plan` que no queda drift.

| Escenario | Cómo inyectarlo | Qué observar |
|---|---|---|
| Upstream lento (A14) | `terraform -chdir=deploy/terraform plan -var-file=deployment.tfvars -var mock_latency_ms=5000 -var mock_tail_latency_ms=5000 -out=a14.tfplan`, aplicar; restaurar con un plan sin `-var` | 504 en ~3 s, después 502 inmediato (breaker); `CircuitOpen`, `Goroutines` vuelve a la base; alarma Errors |
| Contador caído (A12) | `aws elasticache test-failover --replication-group-id edge-<env> --node-group-id 0001` con tráfico ≤ 1 req/s | 429 "Counter temporarily unavailable" con `fail_closed`; `StoreErrors` y su alarma; recuperación sola |
| Tarea eliminada | `LOAD_PROFILE=task-loss` y, al minuto, ECS → servicio `edge-<env>` → Tasks → Stop | Sin errores en el cliente; eventos de drenaje y reemplazo del servicio |

Revocar la regla del security group de Valkey **no** simula la caída: AWS mantiene las conexiones ya establecidas y el pool del proxy las reutiliza. Detener una tarea no equivale a perder una AZ.

## Cómo leer los resultados

- La latencia del cliente incluye la red hasta us-east-2 y los 120 ms del mock. La **latencia propia del proxy** está en CloudWatch → `EdgeProxy` → `ProxyDuration` (p99, periodo 1 min). No restes percentiles de distribuciones distintas.
- Junto a cada perfil registra: CPU y `RunningTaskCount` de ECS, `StoreDuration` y `StoreErrors`, `UpstreamDuration`, alarmas, fecha, imagen y versión de reglas.
- Un 429 esperado de una regla no es un fallo de capacidad. Un 429 con el texto "Counter temporarily unavailable" sí indica un problema del almacén de contadores.
- Si `dropped` > 0, el generador fue el límite, no el sistema.
