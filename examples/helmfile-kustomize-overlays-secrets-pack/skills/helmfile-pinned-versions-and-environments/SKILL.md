---
name: helmfile-pinned-versions-and-environments
description: Guarantee reproducible Kubernetes deployments across dev/staging/prod in Helmfile by pinning chart versions, committing helmfile.lock, and isolating environment values.
---
# Helmfile Reproducibility & Environment Layering

## Release Hygiene
- Pin exact SemVer `version:` on every chart in `helmfile.yaml` (never omit `version` to float latest) and commit `helmfile.lock` so dev, staging, and prod deploy identical chart digests in `helmfile`.
- Structure configuration cleanly into `environments/<env>/values.yaml` merged over `values/base.yaml` using `missingFileHandler: Error` so a typo in a values file path fails loudly instead of silently deploying default settings.
- Explicitly declare inter-release ordering with `needs: [cert-manager/cert-manager]` so CRDs and issuers install before dependent workloads.
