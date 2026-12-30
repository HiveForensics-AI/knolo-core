---
name: cluster-failover-and-graceful-eviction
description: Tune Karmada failover eviction thresholds and PodDisruptionBudgets to prevent split-brain flapping.
---
# Failover Eviction Tuning & Split-Brain Flap Prevention

## Operational Guidance
- Configure PropagationPolicy failover.application grace periods and cluster taint tolerations carefully (for example 60-120s instead of instant eviction) so a transient WAN blip between control plane and member cluster does not trigger mass cross-region pod migrations.
- Pair Karmada control-plane etcd with automated snapshots and HA replicas because control-plane downtime pauses new scheduling even though existing member-cluster workloads keep running uninterrupted.
