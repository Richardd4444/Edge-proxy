# Memoria del proyecto

Región confirmada: us-east-2. Help level: HIGH. El perfil local puede seguir apuntando a us-east-1: pasar región explícita. Nunca cambiar políticas organizacionales para sortear denegaciones.

Go 1.26, Terraform >=1.10, frontend existente React/TS. `scripts/build.sh`; `go test -race ./internal/... ./services/...`; frontend `npm test && npm run build`. Las credenciales no pertenecen al repo ni al contexto del agente.

Contrato: `web/admin-ui/src/shared/api/contract.ts`. Semántica y recortes: `docs/architecture/REQUIREMENTS.md`. No convertir validación estática ni pruebas mock en evidencia de cumplimiento real. Priorizar Must. No modificar el diseño del frontend para integrar el backend.
