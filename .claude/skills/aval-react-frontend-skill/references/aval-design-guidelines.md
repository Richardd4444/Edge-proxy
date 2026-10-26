# Guía de design system Aval

## Propósito

Esta referencia ayuda a mantener una experiencia visual coherente con Aval Asset Management / Aval Fiduciaria
sin inventar especificaciones de marca que deben venir de una fuente corporativa oficial.

## Jerarquía de fuentes

Usa este orden:

1. Paquete oficial del design system del repositorio.
2. Figma/tokens/documentación corporativa aprobada.
3. Componentes existentes del producto.
4. Variables CSS/theme existentes.
5. Como último recurso, patrón visual del sitio público de Aval Fiduciaria.

No reemplaces una fuente superior con inferencias del sitio público.

## Rasgos observables del sitio público

El sitio público presenta:

- marca institucional Aval Fiduciaria / Asset Management;
- predominio de azules/navy en identidad y piezas institucionales;
- fondos claros y grandes áreas en blanco;
- jerarquía tipográfica limpia;
- tarjetas y bloques de contenido para productos y perfiles;
- llamadas a la acción claras;
- navegación orientada a soluciones de inversión;
- contenido para Personas, Empresas e Inversionista Institucional;
- comunicación sobria y de confianza propia de servicios financieros.

## Tokens

Siempre preferir nombres semánticos:

```css
:root {
  --color-bg-canvas: var(--aval-bg-canvas);
  --color-bg-surface: var(--aval-bg-surface);
  --color-text-primary: var(--aval-text-primary);
  --color-text-secondary: var(--aval-text-secondary);
  --color-border-default: var(--aval-border-default);

  --color-brand-primary: var(--aval-brand-primary);
  --color-brand-primary-hover: var(--aval-brand-primary-hover);
  --color-brand-on-primary: var(--aval-brand-on-primary);

  --color-success: var(--aval-success);
  --color-warning: var(--aval-warning);
  --color-danger: var(--aval-danger);
  --color-info: var(--aval-info);

  --radius-sm: var(--aval-radius-sm);
  --radius-md: var(--aval-radius-md);
  --radius-lg: var(--aval-radius-lg);

  --space-1: var(--aval-space-1);
  --space-2: var(--aval-space-2);
  --space-3: var(--aval-space-3);
  --space-4: var(--aval-space-4);
  --space-6: var(--aval-space-6);
  --space-8: var(--aval-space-8);
}
```

Los `--aval-*` deben existir en la aplicación o ser reemplazados por tokens reales. No asignes valores
corporativos ficticios.

## Componentes base esperados

Si el DS los provee, reutiliza:

- Button
- Link
- Input
- Select
- Checkbox
- Radio
- Switch
- TextArea
- FormField
- Alert
- Toast
- Modal/Dialog
- Drawer
- Tooltip
- Tabs
- Breadcrumb
- Card
- Table/DataGrid
- Pagination
- Skeleton
- Spinner
- EmptyState
- Badge
- Accordion
- Header/Nav
- Footer

No dupliques un componente existente.

## Botones

La jerarquía debe ser explícita:

- Primary: acción principal.
- Secondary: acción alternativa.
- Tertiary/Ghost: acción de menor jerarquía.
- Destructive: solo para acciones destructivas.

Evita dos acciones primary compitiendo dentro del mismo bloque.

Estados requeridos:

- default;
- hover;
- focus-visible;
- active;
- disabled;
- loading.

## Formularios

Un `FormField` debe poder expresar:

- label;
- required/optional;
- helper text;
- error;
- success cuando sea necesario;
- hint de formato;
- contador si aplica.

No dependas del color para el error.

## Tarjetas

Úsalas cuando agrupen información o acciones relacionadas. No conviertas toda la interfaz en tarjetas.

Para productos financieros:

- nombre;
- categoría;
- información primaria;
- métricas clave;
- riesgo/condición si aplica;
- CTA;
- notas regulatorias cuando correspondan.

## Tablas

Para información financiera:

- headers semánticos;
- números alineados consistentemente;
- moneda/unidad explícita;
- estado vacío;
- loading;
- error;
- sorting cuando sea útil;
- paginación si el volumen lo requiere;
- estrategia mobile.

## Iconos

Usa la librería oficial. No mezcles familias visuales de iconos. No uses emoji como iconografía de producto.

## Motion

Movimiento sutil, funcional y breve. Nunca debe impedir completar una transacción.
Respeta `prefers-reduced-motion`.

## Contenido

- Español claro.
- Evita tecnicismos innecesarios.
- Las acciones deben usar verbos.
- Mensajes de error deben indicar qué ocurrió y cómo continuar.
- No uses lenguaje alarmista.
- No ocultes condiciones importantes detrás de tooltips si son necesarias para decidir.

## Checklist visual

- ¿Se usan componentes oficiales?
- ¿Los tokens son semánticos?
- ¿Existe una única acción primaria clara?
- ¿Los estados interactivos están implementados?
- ¿El contraste es suficiente?
- ¿Funciona con zoom 200%?
- ¿Los textos largos no rompen el layout?
- ¿Los montos conservan precisión y legibilidad?
- ¿La pantalla mantiene una apariencia sobria y confiable?
