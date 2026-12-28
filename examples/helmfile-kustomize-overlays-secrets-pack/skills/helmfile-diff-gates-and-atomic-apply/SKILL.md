---
name: helmfile-diff-gates-and-atomic-apply
description: Catch unintended Kubernetes manifest diffs before production applies using helmfile diff in PRs, explicit kubeContext guards, and atomic Helm rollbacks.
---
# Diff-Before-Apply & Safe Rollouts

## Deployment Safety
- Require `helmfile -e prod diff --detailed-exitcode` output on every infrastructure PR (paired with `kubeconform` schema validation on `helmfile template`) so reviewers inspect exact Kubernetes YAML deltas before merge.
- Pin `kubeContext` per environment in `helmfile.yaml` so running `helmfile -e prod apply` against the wrong active kubeconfig fails immediately.
- Configure `atomic: true`, `cleanupOnFail: true`, and realistic `timeout: 300` on Helm defaults so failed upgrades roll back automatically without leaving broken half-upgraded releases.
