# Procedimiento reproducible

Desde la raíz y con el perfil autorizado, pasar siempre AWS_REGION=us-east-2; no confiar en el default local. Se necesitan Go 1.26, Terraform >=1.10, Node/npm y Python3. No se necesita Docker para la utilidad OCI incluida.

1. `go test -race ./internal/... ./services/...`; `scripts/build.sh`.
2. `terraform -chdir=deploy/terraform/bootstrap init`; `terraform -chdir=deploy/terraform/bootstrap plan -out=bootstrap.tfplan`; revisar y aplicar ese plan.
3. `go build -o build/image ./scripts/image`. Publicar imágenes con `AWS_REGION=us-east-2 build/image build/proxy <repository-proxy>:<tag>` y `build/image build/mockupstream <repository-mock>:<tag>`. Cada tag es inmutable.
4. Crear `deploy/terraform/backend.hcl`: bucket del bootstrap, key `dev/terraform.tfstate`, region, encrypt=true, use_lockfile=true. `terraform -chdir=deploy/terraform init -backend-config=backend.hcl`.
5. Crear variables del entorno: region, environment, image_tag, admin_zip, proxy_image, mock_image, upstream_url opcional. `terraform ... plan -var-file=deployment.tfvars -out=deployment.tfplan`; revisar y aplicar.
6. `terraform -chdir=deploy/terraform output -json | python3 scripts/connect-frontend.py`; `cd web/admin-ui && npm ci && npm run build`. Subir dist a bucket UI conservando Content-Type y sin public ACL; invalidar CloudFront cuando corresponda.
7. Crear usuario Cognito, grupo edge-admin y enviar invitación únicamente con autorización del destinatario. Probar login, edición, publicación, estado y rollback.
8. Ejecutar aceptación y carga; conservar outputs y resultados sin credenciales.

Destrucción: revisar `terraform -chdir=deploy/terraform plan -destroy -var-file=deployment.tfvars`. Vaciar solo el bucket UI de esta demo antes del destroy (no vaciar estado). Ejecutar destroy con las mismas variables. ECR y bucket de estado pertenecen al bootstrap; limpiar imágenes y decidir explícitamente si retener el estado antes de destruir bootstrap. No borrar recursos ajenos al proyecto ni quitar políticas organizacionales.

En esta sesión TF_DATA_DIR=/tmp/edge-tf-main evita una descarga inicial atascada. El lockfile usa el proveedor AWS 6.70.0; la descarga alternativa fue contrastada con SHA256SUMS oficial. Un nuevo entorno puede usar el init normal.
