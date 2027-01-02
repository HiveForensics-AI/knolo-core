# Prune Guardrails, HPA Drift & Auto-Sync Hygiene

## Preventing Accidental Deletion & Sync Loops
- Attach `argocd.argoproj.io/sync-options: Prune=false` on stateful PVC, StatefulSet, and database CustomResources so a typo or refactor in Git never cascades into immediate production data deletion.
- When using HorizontalPodAutoscaler (HPA) or KEDA, omit `spec.replicas` from Git manifests (or configure `ignoreDifferences` for `/spec/replicas`) so Argo CD does not fight the autoscaler on every self-heal cycle.
- Enable `PruneLast=true` and `RespectIgnoreDifferences=true` in `syncOptions` so replacements come up healthy before obsolete objects are pruned.\n