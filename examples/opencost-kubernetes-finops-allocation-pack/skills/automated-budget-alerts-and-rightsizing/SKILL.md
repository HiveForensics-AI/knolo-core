---
name: automated-budget-alerts-and-rightsizing
description: Export OpenCost JSON allocation snapshots to FinOps pipelines and pair spend spikes with VPA/Goldilocks.
---
# Automated Spend-Anomaly Checks & Rightsizing Feedback Loops

## Operational Guidance
- Query OpenCost /allocation API daily by namespace and controller to detect sudden >25% week-over-week cost spikes caused by runaway autoscaling, orphaned LoadBalancers, or unattached PersistentVolumes.
- Pair OpenCost efficiency scores (usage / request ratio) directly with Goldilocks/VPA rightsizing PRs to reclaim wasted CPU and RAM reservations systematically.
