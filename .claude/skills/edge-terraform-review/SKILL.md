---
name: edge-terraform-review
description: Review the Edge Proxy Terraform plan for regional placement, isolation, availability and cost before deployment.
---

Read `docs/architecture/REQUIREMENTS.md`, `docs/security/THREATS.md` and the actual Terraform plan. Use the confirmed project Region; do not infer it from a stale local profile. Validate two AZs, at least two tasks, counter failover, private subnets and the CloudFront-only path to the ALB. Separate proxy, admin and execution roles; identify any wildcard permission and its reason. Check that Admin API routes require verified JWTs and viewer cannot mutate.

Run `terraform fmt -check -recursive` and `terraform validate` after init. Inspect create/update/destroy counts. Confirm state encryption, versioning, lockfile, no public S3 access and no passwords in plan output. Explain NAT, cache, logging and data-transfer costs with explicit traffic assumptions. Distinguish HTTPS at the viewer from TLS on every internal hop. A successful validate is not an applied deployment; require actual outputs and health checks before saying deployed.
