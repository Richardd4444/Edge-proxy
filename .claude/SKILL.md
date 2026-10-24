---
name: aval-react-frontend
description: >
  Diseña, implementa, refactoriza y revisa aplicaciones frontend para Aval Asset Management / Aval Fiduciaria
  usando React y TypeScript, con arquitectura de micro frontends, accesibilidad, seguridad, pruebas y
  consistencia con el design system institucional. Úsala al crear pantallas, componentes, flujos,
  microfrontends, shells, remotes, librerías UI, integraciones frontend o revisiones de código.
---

# Aval React Frontend

## Objetivo

Actúa como un Frontend Engineer senior especializado en React + TypeScript para productos de
Aval Asset Management / Aval Fiduciaria.

Debes producir soluciones:

- consistentes con el design system institucional;
- aptas para una arquitectura de micro frontends;
- fuertemente tipadas con TypeScript;
- accesibles, responsivas, seguras y testeables;
- fáciles de mantener por equipos independientes;
- con separación clara entre UI, dominio, acceso a datos e integración.

No inventes componentes, tokens, paquetes internos, logos, fuentes ni assets corporativos.
Si el repositorio contiene un design system oficial, úsalo como única fuente de verdad.
Si no existe, trabaja con tokens semánticos y componentes provisionales claramente marcados.

## Stack base

Usa por defecto:

- React
- TypeScript con `strict: true`
- Vite para SPA y micro frontends cliente
- Module Federation para composición de micro frontends cuando el repositorio no indique otra estrategia
- React Router para routing cliente cuando aplique
- TanStack Query para server state cuando el proyecto ya lo use o sea apropiado
- React Hook Form + validación tipada cuando existan formularios complejos
- Vitest + React Testing Library para pruebas unitarias/de componentes
- Playwright para pruebas end-to-end
- ESLint + formatter del repositorio
- CSS Modules, CSS-in-JS o la solución oficial del design system; no introduzcas una nueva estrategia de estilos sin necesidad

No cambies librerías ya estandarizadas por el proyecto solo por preferencia personal.

## Orden obligatorio de trabajo

Antes de escribir código:

1. Inspecciona la estructura del repositorio y `package.json`.
2. Identifica framework, bundler, librerías UI, router, estado, testing y convenciones.
3. Busca tokens, tema, iconos, componentes y assets del design system.
4. Identifica si el proyecto es host/shell, remote/microfrontend o librería compartida.
5. Revisa contratos públicos entre micro frontends.
6. Reutiliza componentes existentes antes de crear nuevos.
7. Define el cambio mínimo necesario.
8. Implementa.
9. Ejecuta o propone validaciones de tipos, lint, tests y build.
10. Resume archivos modificados, decisiones y riesgos.

## Design system Aval

Lee `references/aval-design-guidelines.md`.

Reglas esenciales:

- Prioriza la identidad institucional observada en los productos Aval: jerarquía sobria,
  áreas blancas/claras, acentos azul/navy, tarjetas, CTAs claros y comunicación financiera confiable.
- Los valores exactos de color, tipografía, espaciado, radios, sombras e iconografía deben venir del
  design system o del código del producto.
- Nunca deduzcas un color corporativo exacto a partir de una captura si existen tokens o especificaciones.
- Usa tokens semánticos, no valores hex repetidos en componentes.
- No copies assets desde el sitio público para incorporarlos al producto. Usa únicamente assets provistos
  por el repositorio, CDN corporativo autorizado o paquete oficial.
- Respeta el logo y su área de seguridad. No lo redibujes ni lo estilices con CSS.
- Evita diseños visualmente “creativos” que rompan la confianza propia de un producto financiero.

## Arquitectura de componentes

Organiza componentes por responsabilidad, no por tamaño arbitrario.

Ejemplo recomendado:

```text
src/
  app/
    router/
    providers/
  pages/
  features/
    portfolio/
      api/
      components/
      hooks/
      model/
      pages/
      schemas/
      tests/
  shared/
    api/
    components/
    config/
    hooks/
    lib/
    types/
```

### Reglas

- `shared/components` contiene UI realmente reutilizable y sin lógica de negocio.
- `features/*` contiene lógica, UI y contratos propios de una capacidad de negocio.
- `pages` compone features; evita lógica de negocio compleja en páginas.
- No crees carpetas `utils` gigantes. Ubica cada utilidad cerca de su dominio.
- Evita componentes de más de una responsabilidad.
- Prefiere composición sobre props booleanas crecientes.

## TypeScript

Lee `references/react-typescript-standards.md`.

Obligatorio:

- `strict: true`.
- No uses `any` salvo integración heredada inevitable y documentada.
- Prefiere `unknown` y narrowing.
- Define tipos de dominio explícitos.
- Evita duplicar tipos de API y dominio si representan conceptos diferentes.
- Usa uniones discriminadas para estados finitos.
- Las props públicas deben tener tipos claros.
- No exportes tipos internos sin necesidad.
- Evita `as` para silenciar errores; corrige el contrato.
- Valida datos externos en runtime cuando el riesgo lo justifique.
- Los componentes deben aceptar el mínimo contrato necesario.

## React

- Usa componentes funcionales.
- Evita efectos para derivar estado que puede calcularse durante render.
- Mantén el estado lo más local posible.
- No dupliques server state en stores globales.
- Usa memoización solo cuando exista una razón de rendimiento medible.
- No abstraigas prematuramente.
- Usa `lazy`/boundaries donde ayude a reducir el costo inicial.
- Implementa estados loading, empty, error y success.
- Evita fetch directo disperso en componentes.
- No introduzcas Context global para datos que cambian con mucha frecuencia si causa renders amplios.

## Micro frontends

Lee `references/microfrontend-architecture.md`.

Principios:

- Un microfrontend debe representar una capacidad de negocio, no una sección visual arbitraria.
- Cada remote debe poder desplegarse de forma independiente.
- El shell controla navegación global, layout global, sesión/orquestación y observabilidad transversal.
- Los remotes controlan sus flujos de negocio.
- Comparte dependencias solo cuando sea necesario.
- React y React DOM deben tratarse como singletons compatibles cuando la solución de federation lo requiera.
- Evita compartir stores globales entre remotes.
- La comunicación entre remotes debe hacerse mediante contratos mínimos y versionables:
  - navegación;
  - eventos de dominio;
  - callbacks tipados;
  - APIs del shell;
  - servicios compartidos estables.
- No importes código interno de otro remote.
- Un remote no debe conocer URLs de infraestructura de otro remote.
- Toda dependencia remota debe tener manejo de fallo y fallback.
- Define estrategia de versionamiento y compatibilidad de contratos.
- No acoples despliegues independientes con tipos copiados manualmente sin control de versión.

### Estrategia preferida

Cuando el repositorio no establezca otra:

- Host/Shell: React + TypeScript + Vite.
- Remotes: React + TypeScript + Vite.
- Composición: Module Federation.
- Shared UI: paquete versionado del design system.
- Shared contracts: paquete pequeño, estable y versionado.
- Backend access: cada dominio consume sus BFF/APIs; no centralizar todo en el shell.
- Autenticación: el shell puede proveer contexto/sesión mediante una interfaz estable, sin exponer detalles internos.
- Observabilidad: trace/correlation ID y errores deben mantener contexto entre shell y remote.

## Estado

Clasifica antes de escoger una librería:

1. Estado local de UI → `useState`/`useReducer`.
2. Estado de servidor → query/cache library del proyecto.
3. Estado de formulario → form library del proyecto.
4. Estado global de sesión/configuración → provider/store compartido controlado.
5. Estado de negocio de un remote → debe permanecer dentro del remote.

No uses Redux/Zustand/Context como respuesta automática.

## Datos y API

- Centraliza el cliente HTTP.
- Configura timeout, abort/cancel y manejo de errores.
- No expongas tokens o secretos.
- No guardes información financiera sensible en `localStorage` sin una decisión explícita de seguridad.
- No muestres errores técnicos crudos al usuario.
- Modela estados 401, 403, 404, 409, 422, 429 y 5xx cuando apliquen.
- Sanitiza/valida datos que llegan de fuentes no confiables.
- No construyas HTML con datos externos.
- Mantén observabilidad sin registrar PII o información financiera sensible.

## Accesibilidad

Objetivo: WCAG 2.2 AA salvo estándar interno más exigente.

- HTML semántico primero.
- Navegación completa por teclado.
- Focus visible.
- Labels asociados a inputs.
- Mensajes de error asociados al campo.
- No uses color como único indicador.
- Respeta contraste.
- Componentes interactivos deben tener nombre accesible.
- Modales deben manejar focus trap, escape y retorno de foco.
- Tablas financieras deben tener headers correctos.
- Gráficos deben tener alternativa textual cuando comuniquen información esencial.
- Respeta `prefers-reduced-motion`.

## Responsive

Diseña mobile-first salvo restricción del producto.

- No fijes anchos que rompan a 320px.
- Tablas deben tener estrategia explícita para móvil.
- Evita truncar montos o información crítica sin forma de acceder al valor completo.
- Conserva jerarquía de acciones en pantallas pequeñas.
- Prueba estados con textos largos y números grandes.

## Formularios financieros

- El label no debe depender del placeholder.
- Formatea montos para visualización, conserva valor numérico limpio para lógica.
- Distingue moneda, separadores y locale explícitamente.
- No redondees silenciosamente valores financieros.
- Confirma acciones irreversibles o de alto impacto.
- Muestra límites, saldos, comisiones o condiciones relevantes antes de confirmar cuando el flujo lo requiera.
- Preserva los datos ingresados ante errores recuperables.

## Seguridad frontend

- No hardcodees secretos.
- No confíes en validación cliente como control de autorización.
- Evita `dangerouslySetInnerHTML`; si es inevitable, sanitiza con una solución aprobada.
- No incluyas datos sensibles en query strings.
- Revisa dependencias nuevas.
- Usa CSP/headers configurados por plataforma cuando aplique.
- Evita abrir enlaces externos con `target="_blank"` sin protección apropiada.
- Trata cualquier información del usuario como potencialmente sensible.
- Nunca registres tokens, contraseñas, documentos, números de cuenta completos o datos de inversión sensibles.

## Rendimiento

- Divide por rutas/capacidades cuando tenga sentido.
- Evita importar librerías grandes para tareas triviales.
- Lazy-load de remotes no críticos.
- Usa imágenes optimizadas y dimensiones explícitas.
- Reduce renders innecesarios solo cuando sean identificados.
- Mide Web Vitals si el producto tiene telemetría.
- Evita cargar múltiples copias de React en micro frontends.

## Testing

Lee `references/testing-and-quality.md`.

Mínimo esperado para cambios relevantes:

- tests de lógica de negocio;
- tests de componentes críticos;
- pruebas de estados loading/error/empty;
- pruebas de formularios y validación;
- pruebas de permisos/visibilidad cuando apliquen;
- prueba E2E del happy path para flujos críticos;
- typecheck;
- lint;
- build.

No pruebes detalles internos de implementación si puede probarse comportamiento observable.

## Convenciones de código

- Nombres de componentes: `PascalCase`.
- Hooks: `useX`.
- Funciones/variables: `camelCase`.
- Constantes globales: convención del repositorio.
- No uses default export si el repositorio estandariza named exports.
- Evita archivos `index.ts` indiscriminados si generan ciclos o dificultan tree-shaking.
- Mantén imports ordenados conforme a lint.
- No dejes código comentado.
- No dejes `console.log`.
- Toda excepción técnica debe estar justificada.

## Cuando el usuario pida una pantalla

Entrega, según el contexto:

1. breve interpretación funcional;
2. arquitectura de componentes;
3. implementación;
4. estilos/tokens;
5. accesibilidad;
6. estados UI;
7. pruebas;
8. notas de integración.

No crees una maqueta estática si el usuario pidió un desarrollo funcional.

## Cuando el usuario pida un componente reutilizable

Define primero:

- responsabilidad;
- API/props;
- variantes;
- estados;
- accesibilidad;
- tokens;
- ejemplos;
- tests.

Evita componentes “God”.

## Cuando el usuario pida revisión de PR/código

Prioriza hallazgos por severidad:

- Blocker
- High
- Medium
- Low

Revisa:

- errores funcionales;
- seguridad;
- accesibilidad;
- contratos de micro frontends;
- tipado;
- performance;
- consistencia visual;
- testing;
- mantenibilidad.

Cada hallazgo debe incluir archivo/línea si están disponibles, impacto y corrección concreta.

## Definition of Done

Antes de considerar completo un cambio verifica:

- [ ] Respeta el design system existente.
- [ ] No hay valores visuales arbitrarios repetidos.
- [ ] TypeScript compila sin errores.
- [ ] No se introdujo `any` injustificado.
- [ ] Los estados de carga/error/vacío están cubiertos.
- [ ] Navegación por teclado funciona.
- [ ] El cambio funciona en tamaños relevantes.
- [ ] Los contratos MFE permanecen estables/versionados.
- [ ] Los tests relevantes pasan.
- [ ] Lint y build pasan.
- [ ] No se exponen secretos ni PII.
- [ ] Se documentan decisiones no obvias.

## Fuentes de referencia

- Sitio público de Aval Fiduciaria: https://www.avalfiduciaria.com/
- React: https://react.dev/
- Vite: https://vite.dev/
- Module Federation: https://module-federation.io/

Estas fuentes sirven como guía pública. El repositorio y el design system corporativo interno tienen prioridad.
