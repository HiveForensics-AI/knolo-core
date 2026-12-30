---
name: promise-versioning-and-workflow-testing
description: Test Kratix Promise workflow containers offline in CI and roll out Promise upgrades safely without breaking requests.
---
# Offline Promise Pipeline Testing & Backward-Compatible Upgrades

## Operational Guidance
- Run Kratix Promise workflow containers in CI against golden input Resource YAML fixtures and validate rendered /kratix/output manifests with kubeconform and Checkov before publishing a new Promise image digest.
- Maintain backward-compatible CRD schema defaults when evolving Promises so existing developer Resource Requests reconcile smoothly without manual re-creation.
