# ADR 004 - Observabilidad proporcional

Logs JSON a CloudWatch; métricas EMF agrupadas cada diez segundos y trazas OTel vía collector a X-Ray. Evita cinco eventos EMF por cada petición. Contadores se agregan exactamente; duraciones conservan una muestra uniforme de hasta cien observaciones por serie y lote. Percentiles CloudWatch son sobre esa muestra, no toda la población; para validar el SLO complementar con medición de carga de alta resolución.

Dimensiones: Environment y, en RED por regla, Rule/Decision; nunca IP, API key, path crudo o request_id. La configuración limita a 500 reglas, pero crear muchas reglas aumenta costo de métricas. Logs permitidos aproximadamente 1/256; denegaciones y errores completos inicialmente. Ante ataques sostenidos debe limitarse también ese volumen. Retención siete días. Trazas 1% con decisión del padre; se propaga traceparent. Un request no muestreado tiene trace_id pero no necesariamente un segmento persistido: A16 debe usar una petición muestreada en la demostración.

CloudWatch evita operar Prometheus/Grafana. SNS sin destino externo es notificación simulada; no se afirma entrega a Slack o correo. Umbrales de alarmas requieren calibración. No se construyen canarios porque son Could.
