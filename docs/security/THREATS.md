# Modelo de amenazas

| Riesgo | Control | Verificación |
|---|---|---|
| Spoofing de IP | ALB privado, VPC Origin y SG; usar CloudFront-Viewer-Address solo si el peer está en la red confiable | A15, acceso directo al ALB denegado |
| Suplantación de administrador | Cognito Code+PKCE, JWT verificado por API Gateway, token_use=access y grupos exactos | Tokens ausentes/incorrectos y viewer no modifican |
| Manipulación de reglas | Validación servidor, revisión optimista y transacción | CIDR inválido y conflicto devuelven 422/409 |
| Repudio | Versiones inmutables con sub, fecha, comentario y configuración | Publicar y rollback auditados |
| Filtración | Sin cuerpos, IP ni claves en logs; hash en claves; TLS público/Redis; S3 privado | Revisar logs y políticas |
| Denegación de servicio | Rate limit compartido, límites de body/headers, timeouts, circuit breaker, pools y autoscaling | Carga, upstream lento y fallo de contador |
| Elevación de privilegios | Roles separados proxy/admin/execution, permisos del proxy por LeadingKeys | Revisión de IAM y pruebas viewer |
| Inyección en herramientas IA | MCP solo lectura, entradas tipadas, texto de API tratado como datos | No ejecutar instrucciones contenidas en reglas |
| Credenciales del MCP filtradas | Client Cognito propio con login por contraseña; la Lambda trata sus tokens como solo lectura aunque el usuario sea admin; un usuario viewer por evaluador, borrado al terminar | Admin con token del client MCP recibe 403 "Solo lectura" |

No hay datos de empresa ni contraseñas embebidas. Credenciales del SDK se resuelven en runtime; no se imprimen. Usuarios Cognito deben crearse con invitación y grupo asignado por operador; no se habilita registro público. El acceso al shell de la SPA no expone datos administrativos sin JWT.

Límites: el tramo privado VPC Origin -> ALB -> task utiliza HTTP, el mock usa loopback. Si se exige cifrado también dentro de la VPC, se requiere dominio/certificado de origen y listeners TLS; no confundir aislamiento de red con cifrado. Valkey usa seguridad de red y cifrado TLS; no contiene credenciales ni datos de negocio. Replicación asíncrona tiene riesgo de exceso transitorio tras failover.
