---
name: karpenter-autoscaler-coordination
description: Coordinate Descheduler eviction intervals with Cluster Autoscaler or Karpenter consolidation to avoid fighting.
---
# Coordinating Descheduler with Cluster Autoscaler & Karpenter

## Operational Guidance
- Disable LowNodeUtilization when running Karpenter consolidation on the same node pools (keep only RemovePodsViolatingTopologySpreadConstraint or RemovePodsViolatingInterPodAntiAffinity) so Descheduler does not spread pods that Karpenter is trying to bin-pack.
- Scrape descheduler_pods_evicted_total by strategy and namespace so spikes in repeated evictions immediately surface broken affinity rules or misconfigured resource requests.
