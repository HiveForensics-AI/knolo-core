# Mutation Idempotency, Background Scans & CLI Testing

## Deterministic Policy Lifecycle
- Keep `mutate` patches idempotent (`+(key): value` add-if-not-present anchors in strategic merge patches) so GitOps controllers like Argo CD or Flux do not enter infinite sync-diff loops against Kyverno mutations.
- Gate every policy change in CI using `kyverno test` with explicit positive (pass) and negative (fail) fixture manifests, covering Deployments, CronJobs, and bare Pods (`pod-controllers.kyverno.io/autogen-controllers`).
- Separate `background: true` reporting policies from high-frequency admission-only checks to keep the background controller CPU and API-server list/watch load predictable.\n