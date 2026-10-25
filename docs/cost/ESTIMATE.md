# Estimación, no factura

Región: us-east-2. 30 días = 720 h. 5.000 req/min = 216 M/mes. Una ráfaga de diez minutos a 50.000/min añade 450.000 solicitudes respecto del nominal. No multiplicar todo el mes por diez para representar una ráfaga.

Supuestos de planificación: dos tasks ARM64 de 1 vCPU/2 GiB, dos NAT, ALB, dos nodos cache.t4g.micro, administración de bajo volumen. Precios orientativos, deben contrastarse en el plan de precios vigente antes de mantener el entorno; créditos del plan FREE no son una reducción del costo bruto.

| Componente | Cálculo orientativo | USD/mes |
|---|---|---:|
| Fargate ARM64 | 2 × 720 × (0,03238/vCPU-h + 2 × 0,00356/GiB-h) | 57 |
| NAT | 2 × 720 × 0,045/h | 65 + datos |
| IPv4 públicas NAT | 2 × 720 × 0,005/h | 7 |
| ALB | 720 × 0,0225/h | 16 + LCU |
| Valkey HA | 2 nodos, reserva orientativa | 25–45 |
| Admin/DynamoDB/S3/Cognito | baja actividad, sin datos de negocio | 3–15 |
| Métricas/logs/trazas | depende de reglas activas y muestreo | 15–60 |
| CloudFront | 216 M HTTPS y egreso según geografía/tamaño | variable dominante |

Base sin CloudFront, LCU ni transferencia: aproximadamente USD 188–265/mes (USD 0,26–0,37/h). No incluye impuestos ni descuentos. Con respuesta media 4 KiB, 216 M respuestas representan ~824 GiB; con 64 KiB, ~13,2 TiB. Esa diferencia impide un costo total único fiable. Usando solo una hipótesis ilustrativa de USD 1/M HTTPS y USD 0,085/GiB, CloudFront añadiría ~USD 286 o ~USD 1.337 respectivamente, antes de franquicias/escalones/geografía. **Estas tarifas son supuestos de cálculo, no una cotización verificada para la audiencia del usuario.**

Ráfaga: ocho tasks extra durante diez minutos añadirían ~USD 0,053 de compute; si permanecen una hora, ~USD 0,316. El tráfico adicional y autoscaling real dependen de las mediciones. A 100x, 21.600 M req/mes; no extrapolar el mismo número de tasks ni aplicar precio unitario sin descuentos. Transferencia y HTTPS dominarían; negociar/preciar CloudFront, perfilar pools/Valkey, evaluar ECS/EC2 Graviton con utilización sostenida y sharding solo donde la semántica lo permita.

Optimizaciones: ARM64, retención siete días, agregación EMF, trazas 1%, logs permitidos 1/256, gateway endpoints S3/DynamoDB y no poner API Gateway en el camino de datos. Un NAT único abarata pero pierde independencia de AZ. Savings Plans solo tras medir uso sostenido; no comprometer gasto para una prueba temporal.

Fuentes oficiales consultadas: https://aws.amazon.com/fargate/pricing/ , https://aws.amazon.com/vpc/pricing/ , https://aws.amazon.com/cloudfront/pricing/ . Verificar límites/créditos en AWS Settings > Billing; presupuestos en Billing and Cost Management. Mantener la demo encendida consume el crédito aunque no reciba tráfico.
