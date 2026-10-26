# Edge Proxy · Admin UI

Consola de administración del Edge Proxy (sección 4.7 de la prueba técnica). Es una SPA estática pensada
para publicarse en S3 + CloudFront.

## Pantallas → requisitos

| Pantalla | Ruta | Qué cubre |
|---|---|---|
| Acceso | `/login`, `/auth/callback` | Login/logout con Cognito Hosted UI (Authorization Code + PKCE). En modo `mock`, usuarios `admin` (editor) y `viewer` (solo lectura) |
| Reglas | `/rules` | Regla global y reglas por path **ordenadas por precedencia** (exact > prefix más largo > glob > priority). Crear, editar y eliminar (con confirmación). Aviso de borrador sin publicar |
| Editor de regla | `/rules/global/edit`, `/rules/paths/new`, `/rules/paths/:id/edit` | Validación en cliente de CIDR IPv4/IPv6, números, patrones, cabeceras y conflictos de precedencia. Cada dimensión (IP / rate limit) se puede **heredar de la global**, y se muestran los valores heredados |
| Simulador | `/simulator` | `ip + método + path + headers` contra la versión activa o el borrador: regla aplicada, decisión, código HTTP, contador y explicación paso a paso. Incluye ejemplos de los casos de aceptación |
| Versiones | `/versions` | Historial auditado (autor, fecha, comentario), diff borrador vs. activa y entre dos versiones cualesquiera, publicar y rollback con confirmación y comentario obligatorio |
| Estado | `/status` | Versión cargada por instancia (con indicador de propagación) y métricas del último minuto (req/min, 403, 429), refrescadas cada 10 s |

Criterios transversales: estados de carga/error/vacío en cada pantalla; errores traducidos a mensajes útiles
(401, 403, 404, 409, 422, 429, 5xx con id de referencia); confirmación antes de eliminar, descartar, publicar
o restaurar; diseño responsive sin scroll horizontal desde 320 px; accesibilidad básica (labels asociados,
errores vinculados por `aria-describedby`, foco visible, foco al título al navegar, diálogo modal con foco
atrapado y Escape, tablas con cabeceras, estados que no dependen solo del color).

## Ejecutar

```bash
npm ci
cp .env.example .env.local   # por defecto: VITE_API_MODE=mock, VITE_AUTH_MODE=mock
npm run dev                  # http://localhost:5173
```

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `npm run lint` | ESLint + reglas de hooks de React |
| `npm test` | Vitest + Testing Library: lógica de reglas, validación y pantallas |
| `npm run e2e` | Playwright (escritorio y Pixel 7) sobre el build de producción en modo mock |
| `npm run build` | Typecheck + build estático en `dist/` |

## Configuración (build time)

| Variable | Descripción |
|---|---|
| `VITE_API_MODE` | `http` usa el Admin API real; `mock` usa un adaptador en memoria (desarrollo, demos, e2e) |
| `VITE_API_BASE_URL` | URL base del Admin API |
| `VITE_AUTH_MODE` | `cognito` o `mock` |
| `VITE_COGNITO_DOMAIN`, `VITE_COGNITO_CLIENT_ID`, `VITE_COGNITO_REDIRECT_URI`, `VITE_COGNITO_LOGOUT_URI` | App client **público** de Cognito, sin secret |

Roles: grupo de Cognito `edge-admin` → editor y `edge-viewer` → solo lectura. La UI solo oculta acciones;
la autorización real la aplica el Admin API.

## Contrato del Admin API

La UI consume este contrato, definido en `src/shared/api/contract.ts` y validado en runtime con zod. Lo
implementa `internal/admin` (Lambda detrás de API Gateway con JWT); el OpenAPI está en `docs/openapi.json`.

| Método | Ruta | Notas |
|---|---|---|
| GET | `/v1/draft` | Borrador editable: `{revision, based_on_version, has_unpublished_changes, config}` |
| PUT | `/v1/draft/global` | `If-Match: "<revision>"`; responde 409 si cambió y 422 con `{errors:[{path,message}]}` |
| POST / PUT / DELETE | `/v1/draft/paths[/{id}]` | CRUD de reglas por path, con el mismo control de concurrencia |
| DELETE | `/v1/draft` | Descarta el borrador (vuelve a la versión activa) |
| GET | `/v1/versions`, `/v1/versions/{v}` | Historial y detalle con `config` |
| POST | `/v1/versions` | Publica el borrador: `{comment}` + `If-Match`. Una config inválida → 422 y la activa no cambia |
| POST | `/v1/versions/{v}/rollback` | Crea una versión nueva con el contenido de `v` (queda auditada) |
| POST | `/v1/simulate` | Dry-run: `{ip, method, path, headers, target: active\|draft}` |
| GET | `/v1/status` | Instancias (`config_version`, `last_reload_at`, `healthy`) y métricas por minuto |

Todas las peticiones envían `Authorization: Bearer <token>` y `X-Request-Id`.

## Decisiones

- **React + TypeScript + Vite.** SPA estática que encaja con S3 + CloudFront, con un ecosistema de pruebas
  maduro (Testing Library y Playwright).
- **TanStack Query** para el server state (caché, reintentos solo ante fallos transitorios, refresco de
  Estado). No hay store global: los formularios usan estado local.
- **Sin Module Federation.** Es una sola capacidad de negocio con un solo equipo y un solo despliegue, así
  que los micro frontends añadirían complejidad sin beneficio. La estructura `features/*` permitiría
  separarla si crece.
- **Flujo borrador → publicar.** Las ediciones no afectan al proxy hasta publicar, lo que permite revisar el
  diff y simular contra el borrador. Cada publicación o rollback crea una versión nueva con autor y
  comentario.
- **Validación en cliente como ayuda, no como control.** El Admin API revalida todo (caso A11: 422 y la
  versión activa se mantiene).
- **Tokens en memoria.** En modo Cognito los tokens nunca se guardan en `localStorage`. Solo `state` y
  `code_verifier` de PKCE pasan por `sessionStorage` durante la redirección.
- **Tokens de diseño provisionales.** El repositorio no incluye el design system oficial de Aval:
  `src/shared/styles/tokens.css` define valores neutros (navy/azul, fondos claros) que deben reemplazarse por
  los oficiales. Los componentes solo consumen tokens semánticos. No se incluyen logos ni assets
  corporativos.

## Despliegue (S3 + CloudFront)

La publica Terraform; no se sube a mano. Desde la raíz del repo, con la plataforma ya desplegada
(pasos completos en el [README principal](../../README.md#desplegar)):

```bash
terraform -chdir=deploy/terraform output -json | python3 scripts/connect-frontend.py   # escribe .env.production.local
(cd web/admin-ui && npm ci && npm run build)
terraform -chdir=deploy/terraform plan -var-file=deployment.tfvars -out=ui.tfplan
terraform -chdir=deploy/terraform apply ui.tfplan
```

`connect-frontend.py` solo acepta modo `http` + `cognito` y valores públicos: el app client no tiene secret.
Terraform ya configura el bucket privado con OAC, `index.html` para los 403/404 de las rutas de la SPA,
`assets/*` inmutable, `index.html` con `no-cache` (no hace falta invalidar) y una response headers policy con
CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy`.

## Uso

1. Abre la URL de la UI (`frontend_config.VITE_COGNITO_REDIRECT_URI` sin `/auth/callback`) e inicia sesión
   con el usuario que te invitó un operador. La primera vez Cognito pide cambiar la contraseña temporal.
2. **Reglas**: edita el borrador. Nada afecta al tráfico hasta publicar.
3. **Simulador**: comprueba con target `draft` qué regla aplicaría y por qué.
4. **Versiones**: revisa el diff, publica con un comentario y confirma. Para deshacer, usa rollback a una
   versión anterior (crea una versión nueva auditada).
5. **Estado**: confirma que todas las instancias muestran la nueva versión (≤ 10 s).

Si aparece "No se pudo cargar la información", abre la pestaña Network del navegador: un 401 en el preflight
`OPTIONS` indica que falta la ruta `OPTIONS /{proxy+}` en API Gateway, y un 401 en la petición real indica un
token caducado (cierra sesión y vuelve a entrar). Prueba automática con navegador real (incluye CORS):
`build/live-check` (ver README principal).

## Fuera de alcance / pendiente

- Gráficas de series temporales en Estado: se muestra una tabla de los últimos 15 minutos, accesible y sin
  dependencias. Las gráficas operativas viven en los dashboards de CloudWatch.
- Paginación del historial de versiones: no hace falta con el volumen esperado.
- Renovación silenciosa del token con refresh token: al expirar, la sesión vuelve al login con un aviso.
