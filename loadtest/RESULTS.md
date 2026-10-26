# Evidencia de rendimiento y resiliencia

Mediciones reales en AWS us-east-2 el 2026-10-26 (UTC), camino completo CloudFront -> VPC Origin -> ALB interno -> proxy Fargate ARM64 (2 tareas, 1 vCPU / 2 GB, 2 AZ) -> mock (120 ms, 1 % a 800 ms). Imagen `20261026-v5`. Generador: `scripts/load` desde un único cliente externo; datos crudos en `live-results-capacity.json` y `live-results.json`.

Dos latencias distintas:

- **Propia del proxy**: métrica EMF `ProxyDuration` = tiempo total de la petición menos el del upstream. Es la que corresponde al objetivo p99 <= 10/20 ms.
- **Cliente extremo a extremo**: incluye RTT del cliente a us-east-2 (~150 ms) y el mock (120 ms). No mide el proxy.

## Carga

| Perfil | Enviadas | Resultado | Proxy p50 / p95 / p99 | Cliente p50 / p99 | CPU media | Tareas |
|---|---|---|---|---|---|---|
| Nominal 5.000/min, 2 min | 10.000 | 100 % 200 | 0,71 / 1,25 / **1,95 ms** | 266 / 941 ms | 4 % | 2 |
| Ráfaga 50.000/min, 10 min | 500.000 | 499.825 × 200, 175 × 429 | 0,83 / 1,17 / **1,74 ms** | 271 / 941 ms | 25 % | 2 |
| Estrés 90.000/min, 2 min | 180.000 | 100 % 200 | 0,83 / 1,36 / 6,9 ms (90k+150k) | 269 / 943 ms | 39 % | 2 |
| Estrés 150.000/min, 2 min | 299.621 | 100 % 200; 379 descartadas por el cliente | p99 13,1 ms en el minuto pico | 274 / 947 ms | 58 % | 2 |

Objetivos: p99 propio <= 10 ms nominal y <= 20 ms en ráfaga **cumplidos** con margen amplio.

## Resiliencia

| Escenario | Inyección | Resultado medido |
|---|---|---|
| Upstream lento (A14) | `mock_latency_ms=5000` vía Terraform | 504 en ~3,3 s (presupuesto 3 s + RTT); tras 5 fallos por instancia el breaker abre y responde 502 en ~0,3 s; POST sin reintento 504 a 2,4 s; half-open tras 10 s. Goroutines 11 -> 16 -> 11, heap estable: sin fugas. `CircuitOpen`=1 y alarma `edge-dev-Errors` en ALARM. |
| Caída del contador (A12) | `TestFailover` del primario Valkey (2a -> 2b) con 1 req/s | Failover AWS 22 s; el proxy devolvió 429 "Counter temporarily unavailable" durante 32 s (`fail_closed` global), 0 × 5xx; `StoreErrors`=32; alarma `edge-dev-StoreErrors` en ALARM a los 30 s; recuperación sin intervención. |
| Tarea eliminada | `StopTask` de la tarea en us-east-2b bajo 20.000/min | 80.000/80.000 × 200; drenaje ALB, reemplazo registrado y servicio estable en ~60 s. |

## Hallazgos

1. **Arranque de ráfaga con pool frío.** Los 175 × 429 de la ráfaga son todos `StoreErrors` en el minuto del salto 5k -> 50k/min (`StoreDuration` p99 45 ms en ese minuto; 1,5 ms el resto). El pool Valkey parte con 8 conexiones idle y el timeout de 100 ms no absorbe nuevos handshakes TLS; con `fail_closed` se convierten en 429 (0,035 % de la ráfaga). Mitigaciones: `MinIdleConns` proporcional a la carga esperada, timeout de conexión separado del de lectura, o `fail_open` en la global. No aplicado aún: requiere repetir la ráfaga.
2. **Autoscaling no ejercido.** La CPU media solo superó el objetivo de 55 % durante un minuto a 150.000/min; target tracking no escaló. Dos tareas sostuvieron 30× el nominal. Queda demostrada la holgura, no el escalado; para demostrarlo hace falta estrés sostenido > 3 min sobre 150.000/min o bajar el objetivo temporalmente.
3. **Límite no alcanzado.** A 150.000/min el cuello fue el cliente (379 descartadas), no el sistema. Un generador distribuido es necesario para encontrar el límite real.
4. **Exactitud del contador.** A13 en vivo: 105 permitidas de 160 en 3,7 s con límite 100/min y 2 instancias (cota con relleno: 107). Durante failover la replicación asíncrona puede perder escrituras recientes; tolerancia aceptada y documentada.

## No demostrado

Disponibilidad 99,9 % mensual (requiere observación prolongada), pérdida de una AZ completa (solo nodo Valkey y una tarea) y comportamiento a 100× (solo diseño).

## Para 100×

~3.600 req/s nominales y ~36.000 en ráfaga: autoscaling por solicitudes por target además de CPU, más tareas con mínimos por AZ, Valkey en modo clúster (las claves ya usan hash tag `{regla:clave}`), pool precalentado, endpoints VPC en lugar de NAT para DynamoDB/ECR/logs, generador de carga distribuido y muestreo de logs/trazas revisado por costo.
