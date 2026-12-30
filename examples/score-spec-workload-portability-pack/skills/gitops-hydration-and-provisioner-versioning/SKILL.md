---
name: gitops-hydration-and-provisioner-versioning
description: Pin Score provisioner registries cleanly and feed generated score-k8s manifests into ArgoCD/Flux GitOps.
---
# Pinned Provisioner Packs & Auditable GitOps Hydration

## Operational Guidance
- Pin OCI or Git versions of custom score-k8s provisioner files in CI so platform upgrades roll out predictably and produce clean, reviewable Kubernetes manifest diffs in GitOps repos.
- Keep secrets out of score.yaml literals completely; model every secret as a typed Score resource resolved to local dev fixtures in score-compose and KMS/Vault-backed ExternalSecrets in score-k8s.
