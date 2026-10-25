# Evidencia de rendimiento

Pruebas locales de concurrencia: dos clientes del contador, veinte solicitudes simultáneas, límite cinco; token_bucket y sliding_window permiten exactamente cinco. Ejecutado con miniredis (Lua), no representa latencia ni failover de ElastiCache.

Carga nominal, ráfaga, estrés y resiliencia en AWS: pendientes. No hay todavía evidencia que permita afirmar p99 <=10/20 ms, disponibilidad 99,9%, comportamiento en una pérdida de AZ o capacidad 100x. Los scripts preparados no sustituyen su ejecución.
