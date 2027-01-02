# OpenFGA Authorization Model Versioning & Declarative Tests

## Operational Rules
- Pin an explicit `authorization_model_id` on every production `Check` and `ListObjects` call rather than defaulting to the latest store model so schema rollouts stay atomic with application deployments.
- Author comprehensive `.fga.yaml` test matrices covering allow, deny, indirect group inheritance, and cycle-termination edge cases, and gate every model PR on `fga model test`.
- Avoid deep recursive parent chains (>10 hops) or unbounded wildcard grants (`user:*`) on tenant-scoped types; keep relation graphs shallow and auditable.
- Separate store IDs per environment (dev, staging, prod) and rotate bearer tokens or OIDC client credentials independently per service.

## Verification Checklist
- Run `fga model validate` and `fga model test` in CI with zero skipped assertions.
- Confirm application configs pin an immutable `authorization_model_id` before rollout.\n