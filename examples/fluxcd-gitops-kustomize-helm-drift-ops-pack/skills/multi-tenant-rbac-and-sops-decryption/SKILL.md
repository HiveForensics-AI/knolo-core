---
name: multi-tenant-rbac-and-sops-decryption
description: Stop tenant namespaces from modifying cluster-scoped resources via GitOps.
---
# Multi-Tenant ServiceAccount Impersonation & SOPS/Age Secrets

## Operational Guidance
- Set spec.serviceAccountName on every tenant Flux Kustomization and HelmRelease with --no-cross-namespace-refs enabled on controllers to enforce strict tenant RBAC boundaries.
- Decrypt secrets in-cluster using Flux SOPS integration backed by KMS or rotated age keys, never storing plaintext Secret manifests in Git.
