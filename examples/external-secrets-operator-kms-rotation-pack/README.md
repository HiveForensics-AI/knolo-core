# External Secrets Operator Rotation & SecretStore Isolation Pack

An original Apache-2.0 Knowledge Pack for Kubernetes security and SRE agents governing External Secrets Operator refresh intervals, SecretStore RBAC isolation, deletionPolicy safety, and zero-downtime secret rotation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `a12e65ed6f845c194943c060eeb3c1d598a246f2839ce79542cafe74de3de3ab` |
| State   | `sha256-4cf8af37b6dfa41a1f4fa035d0d900ab48fc0f94244dd2cc77f385c280fdec73` |
| Bundle  | `sha256-ebc91ae1c3d5a6239509161677f1889c220f914b96acf23b148557550972a153` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `secretstore-isolation-and-workload-identity` | Practical rules & verification checklist |
| `refresh-interval-and-rate-limit-hygiene` | Practical rules & verification checklist |
| `zero-downtime-rotation-and-reloader` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/external-secrets-operator-kms-rotation-pack/build.mjs
node examples/external-secrets-operator-kms-rotation-pack/verify.mjs
```
