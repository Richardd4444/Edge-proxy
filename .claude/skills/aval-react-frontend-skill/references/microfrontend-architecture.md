# Arquitectura de micro frontends

## Regla principal

Divide por capacidades de negocio y ownership de equipo.

Ejemplos razonables:

```text
shell
portfolio
investments
transactions
customer-profile
reports
documents
```

Evita:

```text
header-mfe
button-mfe
left-panel-mfe
```

La granularidad visual pequeña genera acoplamiento y complejidad operacional.

## Responsabilidades

### Shell

Debe encargarse de:

- bootstrap;
- navegación global;
- layout global;
- autenticación/orquestación de sesión;
- autorización de alto nivel para rutas;
- feature flags transversales;
- error boundaries globales;
- observabilidad transversal;
- carga/fallback de remotes.

No debe absorber lógica de negocio de todos los dominios.

### Remote

Debe encargarse de:

- rutas de su dominio;
- UI de su dominio;
- reglas de negocio del cliente;
- acceso a APIs/BFF de su dominio;
- estado interno;
- tests de su flujo.

## Contratos

Expón contratos pequeños.

Ejemplo:

```ts
export type Navigate = (to: string) => void;

export interface SessionSnapshot {
  userId: string;
  displayName: string;
  permissions: readonly string[];
}

export interface ShellServices {
  navigate: Navigate;
  getSession(): Promise<SessionSnapshot>;
  reportError(error: unknown, context?: Record<string, string>): void;
}
```

No expongas instancias internas de stores, routers o clientes HTTP si no es necesario.

## Eventos

Para comunicación desacoplada, usa eventos tipados y documentados.

```ts
export type PortfolioEvent =
  | {
      type: "portfolio:selected";
      payload: { portfolioId: string };
    }
  | {
      type: "investment:created";
      payload: { investmentId: string };
    };
```

Define:

- owner;
- versión;
- payload;
- compatibilidad;
- consumidores.

## Dependencias compartidas

Comparte con cuidado:

- react;
- react-dom;
- design system;
- contracts muy estables.

Evita compartir:

- stores de dominio;
- utilidades internas de un remote;
- feature code;
- modelos inestables;
- clientes API específicos.

## Module Federation

Cuando se use Module Federation:

- configura React/ReactDOM según requerimientos de singleton/compatibilidad;
- evita rangos de versión incompatibles;
- documenta `name`, `filename`, `exposes` y `remotes`;
- cada remote debe tener error boundary;
- falla de un remote no debe tumbar el shell completo;
- cache/CDN debe permitir invalidación/versionamiento seguro;
- prueba integración shell + remote en CI.

Ejemplo conceptual de `exposes`:

```ts
exposes: {
  "./PortfolioApp": "./src/app/PortfolioApp.tsx",
}
```

Expón una entrada de aplicación estable en vez de muchos detalles internos.

## Routing

Dos enfoques válidos:

### Shell-owned routes

El shell decide la ruta de primer nivel y monta el remote.

```text
/portfolios/* -> portfolio remote
/transactions/* -> transactions remote
```

### Remote-owned nested routes

El remote administra subrutas dentro de su namespace.

```text
/portfolios/:id
/portfolios/:id/performance
```

Evita que dos remotes sean dueños del mismo namespace.

## Autenticación

El shell puede compartir una abstracción de sesión. No pases tokens mediante props si puede evitarse.
No persistas tokens sensibles por conveniencia del remote.

Autorización de UI no reemplaza autorización backend.

## CSS isolation

Preferencias:

1. design system compartido;
2. CSS Modules/scoped CSS;
3. convenciones de namespaces si el stack heredado lo exige.

Evita estilos globales desde un remote.

## Fallback de remote

Todo remote cargado en runtime debe contemplar:

- loading;
- timeout;
- network error;
- versión incompatible;
- error de render;
- retry cuando sea seguro;
- mensaje de continuidad al usuario.

## Deploy

Cada MFE debería:

- tener pipeline independiente;
- producir artefactos versionados;
- publicar metadata/version;
- permitir rollback;
- tener smoke test post-deploy;
- monitorear errores tras release.

## Observabilidad

Propaga:

- correlation ID;
- release/version del remote;
- nombre del remote;
- route;
- error category.

Nunca registres PII sensible.

## Anti-patrones

- compartir un Redux store gigante entre todos los remotes;
- importar el source code de otro remote;
- obligar a desplegar shell + todos los remotes juntos;
- diseñar remotes por widget;
- duplicar React;
- hardcodear URLs de otros remotes;
- no tener fallback;
- compartir demasiadas dependencias;
- contratos sin versión.
