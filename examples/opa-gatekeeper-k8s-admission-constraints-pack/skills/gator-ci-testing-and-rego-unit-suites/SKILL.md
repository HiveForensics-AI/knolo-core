---
name: gator-ci-testing-and-rego-unit-suites
description: Shift Gatekeeper policies left with gator test and gator verify against rendered Helm/Kustomize manifests.
---
# Shift-Left gator test CI Gates & ConstraintTemplate Unit Suites

## Operational Guidance
- Write gator verify suites (covering both allowed and disallowed sample manifests) for every ConstraintTemplate PR, and run gator test against rendered Helm/Kustomize YAML in app CI pipelines so developers catch policy rejections before ArgoCD sync.
- Prefer modern Gatekeeper CEL (K8sNativeValidation) engines alongside Rego where pure field checks suffice to reduce admission webhook latency and CPU footprint.
