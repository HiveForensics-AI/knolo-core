# Argo CD SyncWaveOrdering, Hooks & ServerSideApply

## Deterministic Multi-Resource Rollouts
- Annotate prerequisite resources (Namespaces, CRDs, ConfigMaps, DB migration Jobs) with `argocd.argoproj.io/sync-wave: "-1"` (`SyncWaveOrdering`) and workloads at `"0"` or `"1"` so Argo CD waits for lower waves to report Healthy before proceeding.
- Enable `syncOptions: ["ServerSideApply=true"]` on large CRDs (Prometheus Operator, Istio, Crossplane) to avoid the 262 KB client-side `kubectl.kubernetes.io/last-applied-configuration` annotation limit.
- Use `argocd.argoproj.io/hook: PreSync` with `hook-delete-policy: BeforeHookCreation` for idempotent schema-migration Jobs so failed migrations abort deployment before traffic shifts.\n