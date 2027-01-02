# Linkerd Zero-Trust mTLS, Retry Budgets & Circuit Breaking Pack

An original Apache-2.0 Knowledge Pack for platform and SRE agents operating Linkerd identity issuer rotation, ServerAuthorization policies, retry budgets, and consecutive-failure circuit breakers.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `062eb24b1531a825c7bd8713665511feddd9663e010b794150c9f833e3e1fb1c` |
| State   | `sha256-c93e7adb866357cdad7d72560e55911a723f220166d7d2f9004793b09afbb9da` |
| Bundle  | `sha256-ff79738ce5b45c279fc1348effeeb0ea1c2db823ce3622800983da0c8baf0ebd` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `identity-issuer-rotation-and-zero-trust-policy` | Practical rules & verification checklist |
| `retry-budgets-and-idempotency-safety` | Practical rules & verification checklist |
| `circuit-breaking-and-opaque-ports` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/linkerd-mtls-retries-circuit-breaking-pack/build.mjs
node examples/linkerd-mtls-retries-circuit-breaking-pack/verify.mjs
```
