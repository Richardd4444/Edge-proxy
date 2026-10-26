# Procedimiento reproducible

Desde la raíz y con el perfil autorizado, pasar siempre AWS_REGION=us-east-2; no confiar en el default local. Se necesitan Go 1.26, Terraform >=1.10, Node/npm y Python3. No se necesita Docker para la utilidad OCI incluida.

1. `go test -race ./internal/... ./services/...`; `go run golang.org/x/vuln/cmd/govulncheck@v1.1.4 ./...` (el escaneo básico de ECR no cubre binarios Go); `scripts/build.sh`. `go.mod` fija la toolchain go1.26.10.
2. `terraform -chdir=deploy/terraform/bootstrap init`; `terraform -chdir=deploy/terraform/bootstrap plan -out=bootstrap.tfplan`; revisar y aplicar ese plan.
3. `go build -o build/image ./scripts/image`. Publicar imágenes con `AWS_REGION=us-east-2 build/image build/proxy <repository-proxy>:<tag>` y `build/image build/mockupstream <repository-mock>:<tag>`. Cada tag es inmutable.
4. Crear `deploy/terraform/backend.hcl`: bucket del bootstrap, key `dev/terraform.tfstate`, region, encrypt=true, use_lockfile=true. `terraform -chdir=deploy/terraform init -backend-config=backend.hcl`.
5. Crear variables del entorno: region, environment, image_tag, admin_zip, proxy_image, mock_image, upstream_url opcional. `terraform ... plan -var-file=deployment.tfvars -out=deployment.tfplan`; revisar y aplicar.
6. `terraform -chdir=deploy/terraform output -json | python3 scripts/connect-frontend.py`; `cd web/admin-ui && npm ci && npm run build`. Repetir plan y apply: Terraform sube `dist/` con su Content-Type (`aws_s3_object`). `index.html` usa `no-cache`, así que no hace falta invalidar CloudFront.
7. Crear usuario Cognito, grupo edge-admin y enviar invitación únicamente con autorización del destinatario. Probar login, edición, publicación, estado y rollback.
8. Ejecutar aceptación y carga; conservar outputs y resultados sin credenciales. Variables comunes: `AWS_REGION`, `EDGE_USER_POOL`, `EDGE_UI_URL`, `EDGE_API_URL`, `PROXY_URL`; `go build -o build/live-check ./scripts/live-check && go build -o build/load ./scripts/load`.
   - Aceptación A01-A13, A15, A17: `EDGE_CHECK_SCRIPT=scripts/live-check/acceptance.mjs EDGE_CHECK_ROLES=admin EDGE_CLIENT_IP=<IPv4 pública> build/live-check`. Publica versiones de prueba auditadas y restaura la activa con rollback.
   - Carga: `EDGE_CHECK_ROLES=admin EDGE_LOAD_TEST=true build/live-check`; `LOAD_PROFILE=task-loss` para carga sostenida durante `StopTask`.
   - A14: `terraform plan -var-file=deployment.tfvars -var mock_latency_ms=5000 -var mock_tail_latency_ms=5000`; volver a aplicar sin `-var` al terminar.
   - A12: `aws elasticache test-failover --replication-group-id edge-<env> --node-group-id 0001` con tráfico por debajo del límite. Revocar el SG no sirve: no corta conexiones ya establecidas.
   - Chromium headless necesita libnss3/libnspr4/libasound2; sin root, `apt-get download` + `dpkg-deb -x` y `LD_LIBRARY_PATH`.

Destrucción: revisar `terraform -chdir=deploy/terraform plan -destroy -var-file=deployment.tfvars`. Vaciar solo el bucket UI de esta demo antes del destroy (no vaciar estado). Ejecutar destroy con las mismas variables. ECR y bucket de estado pertenecen al bootstrap; limpiar imágenes y decidir explícitamente si retener el estado antes de destruir bootstrap. No borrar recursos ajenos al proyecto ni quitar políticas organizacionales.

En esta sesión TF_DATA_DIR=/tmp/edge-tf-main evita una descarga inicial atascada. El lockfile usa el proveedor AWS 6.70.0; la descarga alternativa fue contrastada con SHA256SUMS oficial. Un nuevo entorno puede usar el init normal.
