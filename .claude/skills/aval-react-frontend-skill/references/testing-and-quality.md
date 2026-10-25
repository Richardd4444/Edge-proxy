# Testing y calidad

## Pirámide práctica

### Unit

Para:

- transformaciones;
- validaciones;
- cálculos;
- reducers;
- formatters;
- mappers.

### Component

Para:

- rendering;
- interacción;
- accesibilidad;
- estados async;
- formularios;
- permisos;
- callbacks.

### Integration

Para:

- feature + API mock;
- routing;
- providers;
- contratos entre shell y remote.

### E2E

Para flujos críticos:

- autenticación/inicio;
- consulta de portafolio;
- inversión/transacción;
- confirmación;
- descarga/consulta de documentos;
- acciones sensibles.

## React Testing Library

Prueba como usuario.

Prefiere:

```ts
screen.getByRole("button", { name: /continuar/i })
```

sobre selectores por clase o estructura interna.

## API mocking

Usa MSW o la herramienta aprobada por el repositorio para simular red, no mockees cada hook interno si
puedes probar la integración real del feature.

## Micro frontends

Prueba:

- remote renderizado solo;
- remote cargado por shell;
- remote indisponible;
- contrato incompatible cuando pueda simularse;
- navegación;
- error boundary.

## Accesibilidad

Incluye:

- roles;
- nombres accesibles;
- teclado;
- focus;
- errores de formulario;
- axe o herramienta equivalente si ya está disponible.

## CI gates sugeridos

```text
typecheck
lint
unit/component tests
build
integration tests
e2e critical path
bundle budget
security/dependency scan
```

## Review checklist

Un PR frontend debería poder responder:

- ¿qué problema resuelve?
- ¿qué ruta/feature afecta?
- ¿qué contrato público cambia?
- ¿hay cambio visual?
- ¿hay cambio de accesibilidad?
- ¿hay riesgo de seguridad?
- ¿qué tests lo cubren?
- ¿requiere coordinación de despliegue?
