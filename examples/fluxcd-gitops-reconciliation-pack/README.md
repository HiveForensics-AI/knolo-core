# Flux CD GitOps Reconciliation, Drift Detection & SOPS Decryption Pack

An original Apache-2.0 Knowledge Pack for Kubernetes platform engineers hardening Flux Kustomization health checks, HelmRelease rollback remediation, multi-tenant impersonation, and SOPS/age secret hygiene.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `ff7f02c0416ffe8143e2c884a15cbb3c1534d1e623e5e645873b958cd21f946a` |
| State   | `sha256-6d717ecafd5f30c5d734f44c8413cc917af203d105bd56c9e36f087c865aded1` |
| Bundle  | `sha256-3dfc6f9b373f59135eefda083957a79e181c9a9462a0a2bfd6296dab6ec89e7b` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `multi-tenant-impersonation-and-rbac` | Practical rules & verification checklist |
| `kustomization-depends-on-and-prune` | Practical rules & verification checklist |
| `sops-age-secret-decryption-hygiene` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/fluxcd-gitops-reconciliation-pack/build.mjs
node examples/fluxcd-gitops-reconciliation-pack/verify.mjs
```
