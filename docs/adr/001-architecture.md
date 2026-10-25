# ADR 001 - Plano de datos y plano de control

Aceptada para implementación. Proxy Go en ECS Fargate ARM64, dos tasks en dos AZ; Admin API Go en Lambda detrás de HTTP API; SPA en S3 privado + CloudFront; Cognito para los operadores. Valkey HA guarda contadores. DynamoDB guarda borrador, versión activa, historial y heartbeat.

Fargate elimina administración de hosts manteniendo un proceso persistente y pools HTTP/Redis. EC2 podría costar menos a utilización alta pero añade operación. EKS no es proporcional a 83 req/s. Lambda no se usa para el proxy por la latencia del camino de datos; API Gateway no sustituye la lógica propia.

El ALB es privado y CloudFront accede mediante VPC Origin. El listener solo recibe tráfico permitido por security groups; el cliente no elige la cabecera de IP generada por CloudFront. Los endpoints administrativos tienen JWT y control por grupos independiente del plano de datos.

Dos NAT preservan disponibilidad por AZ pero tienen costo fijo relevante. S3 y DynamoDB usan gateway endpoints sin cargo horario. Endpoints privados por interfaz para todos los servicios se evaluarían por costo; no se mezclan Regions. El upstream real debe usar HTTPS; el mock local usa loopback.

A 100x: medir perfiles CPU, latencia de Valkey y presión del pool; aumentar tasks y capacidad del contador antes de cambiar plataforma. Una clave global muy caliente no se soluciona con sharding arbitrario sin cambiar garantías.
