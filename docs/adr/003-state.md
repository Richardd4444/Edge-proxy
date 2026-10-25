# ADR 003 - Contadores y configuración

Valkey ejecuta Lua atómico con TIME del servidor; la clave combina regla, hash SHA256 del sujeto y hash de política. IP/API key nunca se incluyen en métricas ni logs. Una modificación de política inicia un bucket distinto. Las reglas por path tienen contadores independientes aunque hereden parámetros.

Token bucket: capacidad limit+burst y recarga limit/window. A lo largo de T segundos el máximo es aproximadamente capacidad + T*limit/window; esta tolerancia temporal es deliberada. Sliding window conserva marcas de tiempo y permite hasta limit+burst dentro de una ventana. A mayor cardinalidad usa más memoria. Ambos algoritmos son correctos entre tasks contra el mismo primario. Failover de una réplica asíncrona puede perder escrituras recientes y permitir solicitudes adicionales; no se declara exactitud absoluta durante failover.

Ante error de contador se cumple fail_open o fail_closed y se emite StoreErrors. Fail_closed responde 429 y Retry-After. No se consume contador si la IP está bloqueada.

DynamoDB usa lecturas consistentes y TransactWriteItems para guardar versión y estado conjuntamente. El borrador tiene revisión optimista. Poll cada 10 segundos, validación y sustitución atómica; una lectura fallida mantiene la última configuración válida. AppConfig gradual es Should y se omite. S3 simplificaría distribución, pero requeriría coordinar auditoría y escritura concurrente en otro almacén.

Historial crece sin tocar las versiones previas. Estado y borrador están acotados por tamaño; DynamoDB limita cada item a 400 KiB, por eso la aplicación aplica límites conservadores. Scan de historial/heartbeat es suficiente para la prueba; a mayor volumen incorporar sort key e índices para consultas paginadas.
