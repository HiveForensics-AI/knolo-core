# Dependency Ordering, Health Checks & Prune Safety

## Safe Rollouts Without Cascading Deletions
- Express CRD -> operator -> workload ordering explicitly with `spec.dependsOn` and `spec.wait: true` (with a bounded `spec.timeout`) so Flux pauses dependent Kustomizations until CRDs and webhook servers report Ready.
- Protect stateful PVCs and databases with `kustomize.toolkit.fluxcd.io/prune: disabled` so accidental removal from Git never destroys persistent volumes.
- Enable `spec.driftDetection.mode: enabled` on `HelmRelease` with `remediation.retries: 3` and `rollback` configured so broken chart upgrades revert cleanly.\n