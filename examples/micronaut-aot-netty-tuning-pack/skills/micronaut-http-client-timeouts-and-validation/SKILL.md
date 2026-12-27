---
name: micronaut-http-client-timeouts-and-validation
description: Harden Micronaut HTTP boundaries using explicit client read/connect timeouts, server max-request-size caps, and Jakarta Bean Validation.
---
# HTTP Client Safety & Input Validation

## Boundary Guardrails
- Configure explicit `micronaut.http.client.connect-timeout`, `read-timeout`, and connection `pool.max-connections` per downstream service so one slow dependency cannot exhaust Netty channels.
- Cap `micronaut.server.max-request-size` and `multipart.max-file-size` deliberately and annotate controller parameters with `@Valid` + Jakarta constraints (`@NotBlank`, `@Size(max=...)`, `@Min/@Max`).
- Expose `/health/liveness` and `/health/readiness` cleanly on a separate management port (not public ingress) with bounded DB health timeouts.
