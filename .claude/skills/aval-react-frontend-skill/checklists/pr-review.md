# Checklist de revisión de PR

## Blockers

- [ ] Rompe build/typecheck.
- [ ] Expone secretos o datos sensibles.
- [ ] Rompe contrato MFE sin compatibilidad.
- [ ] Duplica React o crea incompatibilidad crítica.
- [ ] Acción financiera crítica sin control/confirmación necesaria.
- [ ] Error de autorización tratado solo en frontend.

## Funcional

- [ ] Cumple el flujo solicitado.
- [ ] Loading/error/empty/success.
- [ ] Errores recuperables preservan contexto.
- [ ] No hay race conditions obvias.
- [ ] Cancelación/unmount bien manejados si aplica.

## TypeScript

- [ ] Sin `any` injustificado.
- [ ] Sin casting para ocultar incompatibilidades.
- [ ] Tipos de dominio claros.
- [ ] Props mínimas.
- [ ] Estados imposibles evitados.

## React

- [ ] Sin efectos innecesarios.
- [ ] Estado en el nivel correcto.
- [ ] Sin duplicación de server state.
- [ ] Keys estables.
- [ ] Error boundaries cuando aplica.

## Design system

- [ ] Usa componentes existentes.
- [ ] Usa tokens.
- [ ] Jerarquía de CTAs.
- [ ] Responsive.
- [ ] Estados interactivos.
- [ ] Consistencia de iconografía.

## Accesibilidad

- [ ] Teclado.
- [ ] Focus visible.
- [ ] Labels.
- [ ] Errores asociados.
- [ ] Contraste.
- [ ] Semántica.
- [ ] No depende solo del color.

## MFE

- [ ] Boundary de dominio correcto.
- [ ] Sin imports internos entre remotes.
- [ ] Fallback de carga.
- [ ] Contrato estable/versionado.
- [ ] Shared dependencies justificadas.
- [ ] Deploy independiente preservado.

## Testing

- [ ] Lógica crítica.
- [ ] Componentes críticos.
- [ ] Error/empty/loading.
- [ ] E2E si el flujo es crítico.

## Seguridad

- [ ] Sin PII en logs.
- [ ] Sin tokens en storage inseguro sin decisión.
- [ ] Sin HTML no sanitizado.
- [ ] Sin datos sensibles en URL.
