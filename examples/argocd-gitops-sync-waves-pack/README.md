# Argo CD GitOps Sync Waves, Drift & AppProject RBAC Pack

An original Apache-2.0 Knowledge Pack for Kubernetes release agents hardening Argo CD sync waves, ServerSideApply CRD ordering, prune safety, and multi-tenant AppProject isolation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `d1d12a16c27678db9e2aae83440663c5228ba214b9489fc2da9d11404f96e19f` |
| State   | `sha256-01c8a50704be1c01a7d75a133405359e9bb52cf04710cb7fbf63433ba1ec6215` |
| Bundle  | `sha256-1fe8fe0dee7ce92990b2a665d2f09fb9f8ccc30b6699bc7e4f68df8dbbd74ba2` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `sync-waves-hooks-and-crd-apply` | Practical rules & verification checklist |
| `prune-safety-and-drift-suppression` | Practical rules & verification checklist |
| `appproject-rbac-and-repo-pinning` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/argocd-gitops-sync-waves-pack/build.mjs
node examples/argocd-gitops-sync-waves-pack/verify.mjs
```
