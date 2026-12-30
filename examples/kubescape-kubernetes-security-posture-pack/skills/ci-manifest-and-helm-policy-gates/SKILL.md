---
name: ci-manifest-and-helm-policy-gates
description: Run Kubescape NSA/MITRE/CIS scans in CI against raw manifests and rendered Helm charts with severity thresholds.
---
# Shift-Left Kubescape Manifest & Helm Policy Gates

## Operational Guidance
- Render Helm charts (helm template) before running kubescape scan framework nsa --severity-threshold high --compliance-threshold 85 in CI so templated securityContext and RBAC values are evaluated accurately.
- Track approved, time-bounded risk waivers in versioned --exceptions JSON files scoped to exact namespace, kind, and name rather than globally disabling security controls.
