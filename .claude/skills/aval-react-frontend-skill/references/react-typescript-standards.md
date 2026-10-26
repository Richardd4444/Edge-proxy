# Estándares React + TypeScript

## tsconfig

La intención mínima es equivalente a:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "useUnknownInCatchVariables": true
  }
}
```

No fuerces estas opciones si rompen un repositorio heredado sin un plan de migración. Para código nuevo,
escríbelo como si estuvieran activadas.

## Tipos de dominio

Prefiere tipos expresivos:

```ts
type Currency = "COP" | "USD";

interface Money {
  amount: number;
  currency: Currency;
}
```

Para montos de alta precisión, respeta el modelo definido por backend/producto y evita asumir que `number`
es suficiente.

## Estados

Usa uniones discriminadas:

```ts
type LoadState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; error: Error };
```

Evita combinaciones imposibles como:

```ts
isLoading: boolean;
isError: boolean;
data?: T;
error?: Error;
```

## Props

Bueno:

```ts
interface AccountSummaryProps {
  accountName: string;
  balanceLabel: string;
  onViewDetails(): void;
}
```

Evita pasar objetos gigantes del backend si el componente solo usa tres campos.

## Eventos

Permite inferencia inline. Tipar explícitamente cuando el handler se extrae.

## API

No confíes ciegamente en `response.json()`.

Cuando el riesgo o complejidad lo requiera, valida runtime con la librería aprobada por el proyecto.

## `any`

No permitido como salida rápida.

Alternativas:

- `unknown`;
- generic;
- type guard;
- union;
- tipo mínimo;
- wrapper para librería legacy.

## Casting

Evita:

```ts
const user = data as User;
```

Prefiere validación o narrowing.

## Hooks

Un hook debe encapsular una responsabilidad clara.

```ts
function usePortfolioSummary(portfolioId: string) {
  // query + mapping + states
}
```

No uses hooks como contenedor genérico de todo un feature.

## Refs

No uses refs para controlar estado declarativo.

## Errores

En `catch`, trata el error como `unknown` y normalízalo.

```ts
function toAppError(error: unknown): AppError {
  if (error instanceof Error) {
    return { message: error.message, cause: error };
  }

  return { message: "Unexpected error", cause: error };
}
```

## Component API

Si una API empieza a crecer con flags:

```tsx
<Card
  bordered
  compact
  clickable
  elevated
  selected
  interactive
/>
```

evalúa variantes o composición.

## Imports

No cruces boundaries de feature mediante rutas internas:

```ts
// Evitar
import { something } from "../../other-feature/internal/service";

// Mejor
import { publicContract } from "@features/other-feature";
```

cuando el repositorio tenga una API pública por feature.
