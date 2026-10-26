# Arquitectura

```mermaid
flowchart LR
  client[Cliente] -->|HTTPS| cf[CloudFront datos]
  cf -->|VPC Origin privado| alb[ALB interno]
  alb --> proxy[Go proxy - Fargate - 2 AZ]
  proxy -->|TLS / Lua atómico| valkey[Valkey primario y réplica]
  proxy --> upstream[Upstream HTTPS o mock local]
  operator[Operador] --> ui[CloudFront UI + S3 privado]
  ui --> cognito[Cognito PKCE]
  ui -->|JWT| api[API Gateway HTTP]
  api --> admin[Go Admin Lambda]
  admin --> db[DynamoDB versiones y borrador]
  db -->|poll 10s| proxy
  proxy --> cw[CloudWatch / X-Ray]
  admin --> cw
  cw --> sns[Alarmas SNS]
```

```mermaid
flowchart TD
  request[Petición] --> ip[IP real desde borde confiable]
  ip --> match[Exact - prefix más largo - glob - priority]
  match --> inherit[Herencia separada IP / rate limit]
  inherit --> deny{IP permitida}
  deny -->|No| forbidden[403]
  deny -->|Sí| count{Contador atómico}
  count -->|Excede| limited[429 + Retry-After]
  count -->|Permitido| circuit[Circuit breaker y timeout]
  circuit --> upstream[Upstream]
  upstream --> response[Respuesta o 502/504]
```

```mermaid
sequenceDiagram
  participant UI
  participant Admin
  participant DDB as DynamoDB
  participant Proxy
  UI->>Admin: Editar con If-Match revisión
  Admin->>Admin: Validar esquema, CIDR y conflictos
  Admin->>DDB: Guardar borrador condicional
  UI->>Admin: Publicar con comentario
  Admin->>DDB: Transacción: versión inmutable + estado activo
  loop Cada 10 segundos
    Proxy->>DDB: Lectura consistente de estado
    Proxy->>Proxy: Validar y atomic swap
    Proxy->>DDB: Heartbeat con versión cargada
  end
  UI->>Admin: Consultar estado de instancias
```
