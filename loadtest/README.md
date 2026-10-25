# Carga y resiliencia

Antes de medir, publicar una regla que permita la carga nominal y de ráfaga. El límite inicial 100/min por IP bloquearía al generador y no mediría capacidad del proxy. Guardar versión anterior y hacer rollback al terminar. Nunca presentar 429 esperados como fallo de capacidad.

`PROXY_URL=https://... MODE=nominal k6 run loadtest/edge.js`

Repetir `MODE=burst` (50.000/min, diez minutos) y `MODE=stress`. Conservar resultados con nombres distintos. k6 mide latencia extremo a extremo: la latencia **propia** del proxy se obtiene de CloudWatch ProxyDuration y trazas; no restar percentiles de distribuciones distintas.

Resiliencia: variar LATENCY_MS a 5000 en mock, desplegar y comprobar 504/circuit breaker; cortar el acceso al contador en un entorno de prueba y comprobar ambas políticas y alarma; detener una task y observar reposición/drenaje. Restaurar cada condición. Interrumpir una AZ no se simula eliminando una task y no se debe afirmar equivalencia.

Informe: p50/p95/p99, errores y dropped_iterations, tasks/CPU/memoria, StoreDuration/Errors, exceso de cuota y tiempos de propagación. Registrar fechas, versión y configuración exactas. Resultados no ejecutados se marcan pendientes.
