# Verificación registrada

## Completado

- Lectura íntegra de las 16 páginas del PDF y contraste con la conversación compartida.
- Go: compilación ARM64, go vet y go test -race para reglas, proxy y Admin API.
- Pruebas de precedencia/herencia, deny IPv4/IPv6, conflictos/CIDR inválidos, spoofing, POST sin retry, conservación de método/path/query/header/body, fail_open/fail_closed, atomicidad entre dos clientes y tipos de span (SERVER/CLIENT).
- Frontend: 60 pruebas, typecheck y build.
- MCP: tres pruebas de herramientas de lectura y prohibición de publicación.
- Skills de revisión: validador de formato aprobado; `edge-terraform-review` aplicada al plan del 2026-10-26.
- Terraform fmt, validate, plan y comprobaciones estructurales: privado, JWT, S3 y caché HA/TLS. Plan final sin cambios (exit 0) tras revertir todas las inyecciones.
- ECR: imágenes ARM64 `20261026-v5`. Checksum oficial del proveedor Terraform verificado.
- Sitio publicado: https://d3p33634ebzowj.cloudfront.net
- Prueba real en Chromium: Cognito Hosted UI + PKCE; API autenticada; simulación; CIDR inválido 422; revisión obsoleta 409; publicación e historial; rollback; viewer recibe 403 al modificar. Usuarios temporales eliminados, sin correo enviado.
- Administrador solicitado creado y Cognito aceptó la invitación por correo. No se leyó ni fijó su contraseña.

## Aceptación en vivo (2026-10-26)

Camino CloudFront -> ALB -> proxy -> mock; `scripts/live-check/acceptance.mjs`, resultados en `loadtest/acceptance-results.json`. Las versiones de prueba se publicaron por la Admin API (auditadas) y se restauró la versión inicial con rollback.

| Caso | Resultado |
|---|---|
| A01 | 200, cuota global 100 |
| A02 / A07 | 403 con la IP del cliente en la denylist global; /reports hereda la IP global |
| A03 | 403 fuera de la allowlist de login |
| A04 | 200 ×5 y 429 con Retry-After 11 |
| A05 | GET /auth/login aplica global (simulador: sin regla) |
| A06 | Clave A recibe 429 (20 + burst 5 + relleno); clave B 200 |
| A08 / A09 | /api/v2/ gana a /api/; exact /auth/login gana a prefix /auth/ |
| A10 | Propagación 4,7 a 11,3 s a todas las instancias |
| A11 | 422 "IP o CIDR inválido"; versión activa sin cambio |
| A12 | Failover Valkey: 429 fail_closed 32 s, `StoreErrors` y alarma; ver `loadtest/RESULTS.md` |
| A13 | 105/160 permitidas con 2 instancias, límite 100/min (cota con relleno 107) |
| A14 | 504 dentro de 3 s, breaker 502 inmediato, sin fugas; ver `loadtest/RESULTS.md` |
| A15 | X-Forwarded-For falsificado no evita ni provoca bloqueo |
| A16 | Traza X-Ray `edge-proxy` (resolve_rules, check_ip, rate_limit, upstream) -> `edge-mock` y log JSON con el mismo trace_id |
| A17 | Rollback crea versión `rollback_of` auditada, propagada en 9,4 s, tráfico 200 |

## Corregido durante la validación

- **Trazas incompletas (A16).** Los spans del proxy se creaban como INTERNAL; el exportador X-Ray los dejaba como subsegmentos huérfanos y la traza solo mostraba el mock. Ahora `proxy.request` es SERVER y `upstream` CLIENT; prueba unitaria añadida.
- **Vulnerabilidades no detectadas por ECR.** El escaneo básico de ECR reportó 0 hallazgos, pero `govulncheck` encontró 12 vulnerabilidades alcanzables de la biblioteca estándar (go1.26.8) y x/net. Toolchain fijado a go1.26.10 y x/net v0.60.0; `govulncheck`: sin vulnerabilidades.
- **Cabeceras del plano de datos.** HSTS y nosniff en CloudFront del proxy; HTTP redirige a HTTPS (antes 403).
- **UI sin acceso a la Admin API (CORS).** La ruta `$default` con autorizador JWT también capturaba el preflight `OPTIONS` y respondía 401, así que la UI publicada no podía cargar datos. La verificación anterior no lo detectó porque las llamadas a la API se hacían desde Node, fuera de las reglas CORS del navegador. Añadida la ruta `OPTIONS /{proxy+}` sin autorización (patrón documentado por AWS), la Lambda responde 204 a `OPTIONS` sin datos, y `browser.mjs` ejecuta ahora las llamadas dentro de la página. Verificado: preflight 204 solo para el origen de la UI, GET sin token 401, flujos admin y viewer completos en Chromium.
- **Glob distinto en UI y proxy.** La UI traducía `**` como "cualquier cosa, incluida /" y trataba `[` como literal; Go usaba `path.Match` (`**` no cruzaba `/` y `[...]` era una clase). Una regla `glob /a/**` coincidía con `/a/b/c` en la vista previa pero no en el tráfico, y un patrón con `[` sin cerrar se aceptaba en la UI y la API lo rechazaba con 422. `rules.globMatch` replica ahora `globToRegExp` del front, con caché de regex compiladas; pruebas en `TestGlobMatchesAdminUISemantics`. Requiere desplegar imagen y Lambda nuevas.
- **Clientes IPv6 recibían 400 (2026-10-27).** `ClientIP` usaba `net.SplitHostPort` sobre `CloudFront-Viewer-Address`. AWS solo documenta la forma IPv4 (`ip:port`); una IPv6 sin corchetes (`2001:db8::5:50000`) se rechazaba y el proxy respondía "Invalid forwarding metadata". Las pruebas en vivo no lo detectaron porque el cliente de prueba solo tenía IPv4. `viewerAddr` separa el puerto por el último `:` y acepta las formas con y sin corchetes; también exige puerto numérico. Prueba: `TestViewerAddressFormats`. Desplegado en la imagen `20261027-v6`.
- **MCP utilizable por evaluadores sin token manual (2026-10-28).** El MCP exigía un access token de 1 hora copiado del navegador, inviable si los evaluadores se conectan en un momento desconocido. Nuevo app client `edge-dev-mcp` (`USER_PASSWORD_AUTH` + refresh, sin secreto); el servidor inicia sesión con `InitiateAuth`, renueva con el refresh token y reintenta una vez ante 401. Los tokens por contraseña no traen el scope `openid`, por lo que la ruta acepta también `aws.cognito.signin.user.admin`; para que eso no abra escritura sin PKCE, la Lambda trata como solo lectura cualquier token de ese client. Verificado en vivo: viewer lee y simula por stdio JSON-RPC; admin con el client MCP recibe 403 "Solo lectura"; UI admin y viewer sin cambios (`build/live-check`). Pruebas: `mcp/test_server.py` (8) y `TestAdminAuthorizationAndContract`.
- **Mock parametrizable por Terraform** (`mock_latency_ms`, `mock_tail_latency_ms`, `mock_error_percent`) para reproducir fallos sin cambios manuales.

## Limitaciones conocidas

Sin dominio propio, los saltos internos VPC Origin/ALB/task usan HTTP. HTTPS al cliente y TLS en Valkey están configurados. No hay demostración de 99,9 % mensual, de pérdida completa de una AZ ni de escalado automático (la carga no lo requirió). La ráfaga desde pool frío produjo 175 × 429 por timeouts del contador (hallazgo abierto). Notificaciones SNS sin suscripción externa se consideran simuladas. Costos son estimaciones con supuestos, no factura ni cotización. El escaneo de imagen y dependencias se ejecuta manualmente: no hay pipeline CI/CD (recorte declarado).
