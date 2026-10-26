---
name: edge-proxy-review
description: Review changes to this Edge Proxy's rule evaluation, forwarding, concurrency, or rate limiting against its acceptance cases.
---

Read `docs/architecture/REQUIREMENTS.md` and the changed Go files. Preserve exact > longest prefix > glob precedence, method filtering and separate IP/rate inheritance. Check deny precedence, IPv4/IPv6 and trust boundaries before using forwarding headers. Verify counter atomicity across clients, failure policy, and no mutation during simulation.

Run `go test -race ./internal/... ./services/...`. For transport changes, test idempotent retry boundaries, response body closure, deadline and shutdown. For config changes, verify invalid config leaves the active snapshot intact and competing publications conflict. Report findings with file, failure scenario and test evidence. Never claim A10-A17 live acceptance from unit tests alone.
