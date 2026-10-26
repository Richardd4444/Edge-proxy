# Verificación registrada

## Completado

- Lectura íntegra de las 16 páginas del PDF y contraste con la conversación compartida.
- Go: compilación ARM64, go vet y go test -race para reglas, proxy y Admin API.
- Pruebas de precedencia/herencia, deny IPv4/IPv6, conflictos/CIDR inválidos, spoofing, POST sin retry, conservación de método/path/query/header/body, fail_open/fail_closed y atomicidad entre dos clientes.
- Frontend: 60 pruebas, typecheck y build.
- MCP: tres pruebas de herramientas de lectura y prohibición de publicación.
- Skills de revisión: validador de formato aprobado.
- Terraform fmt, validate, plan y comprobaciones estructurales: privado, JWT, S3 y caché HA/TLS.
- ECR: imágenes ARM64 publicadas. Checksum oficial del proveedor Terraform verificado.
- Sitio publicado: https://d3p33634ebzowj.cloudfront.net
- Prueba real en Chromium: Cognito Hosted UI + PKCE; API autenticada; simulación; CIDR inválido 422; revisión obsoleta 409; publicación e historial; rollback; viewer recibe 403 al modificar. Usuarios temporales eliminados, sin correo enviado.
- Administrador solicitado creado y Cognito aceptó la invitación por correo. No se leyó ni fijó su contraseña.

## En progreso

Valkey en dos AZ y arranque de Fargate. Se reintentó un error transitorio 408 del primer CreateReplicationGroup; no se duplicaron recursos. Carga y pruebas del camino de datos todavía no se presentan como aprobadas.

## Limitaciones conocidas

Sin dominio propio, los saltos internos VPC Origin/ALB/task usan HTTP. HTTPS al cliente y TLS en Valkey están configurados. No existe todavía demostración de 99,9% mensual ni falla de AZ real. Notificaciones SNS sin suscripción externa se consideran simuladas. Costos son estimaciones con supuestos, no factura ni cotización.
