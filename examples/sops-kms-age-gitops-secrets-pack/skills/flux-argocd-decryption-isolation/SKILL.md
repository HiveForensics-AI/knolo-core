---
name: flux-argocd-decryption-isolation
description: Decrypt SOPS files inside Flux kustomize-controller or ArgoCD plugins with per-tenant IAM roles.
---
# GitOps Controller Decryption & Multi-Tenant Key Scoping

## Operational Guidance
- Wire Flux Kustomization decryption.provider: sops (or ArgoCD KSOPS) to scoped per-environment KMS IAM roles or per-tenant age Secrets rather than granting one cluster-wide decryption key across all namespaces.
- Avoid piping sops -d plaintext output into CI shell logs or temporary files on shared runners; pass decrypted streams directly via process substitution or in-memory mounts.
