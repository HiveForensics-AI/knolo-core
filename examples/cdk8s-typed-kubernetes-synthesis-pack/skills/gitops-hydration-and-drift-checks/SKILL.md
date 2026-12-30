---
name: gitops-hydration-and-drift-checks
description: Commit synthesized dist/ manifests cleanly for ArgoCD/Flux or run CI drift checks verifying dist/ matches source.
---
# GitOps Manifest Hydration & Zero-Drift CI Verification

## Operational Guidance
- Either commit synthesized dist/*.k8s.yaml artifacts to a dedicated deployment branch for zero-plugin ArgoCD/Flux syncs, or run a CI check (cdk8s synth && git diff --exit-code dist/) proving committed manifests match source code.
- Pair synthesized cdk8s YAML with kubeconform and Kyverno/Checkov validation in CI before merging so schema and policy regressions fail long before cluster reconciliation.
