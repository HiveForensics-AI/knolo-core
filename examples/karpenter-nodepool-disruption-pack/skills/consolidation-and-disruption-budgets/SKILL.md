# Karpenter Consolidation & DisruptionBudgetCap Hygiene

## Balancing Cost Savings vs Service Stability
- Set explicit `disruption.budgets` (`DisruptionBudgetCap`) on every `NodePool` (e.g. `nodes: "10%"` normally and `nodes: "0"` with a cron schedule during peak checkout or market-open windows) so Karpenter never drains half the cluster simultaneously during AMI drift or consolidation.
- Choose `consolidationPolicy: WhenEmptyOrUnderutilized` with a sensible `consolidateAfter` (e.g. `1m`–`5m`) for stateless services, and `WhenEmpty` for batch/ML training pools where mid-job eviction wastes hours of compute.
- Protect non-resumable pods with `karpenter.sh/do-not-disrupt: "true"` and pair critical deployments with strict `PodDisruptionBudget` (`minAvailable` / `maxUnavailable`).\n