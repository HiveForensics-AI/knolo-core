---
name: sentinel-keeper-fencing-and-store-ha
description: Keep Stolon cluster state consistent across etcd or Kubernetes ConfigMap stores without split-brain.
---
# Sentinel Election, Keeper Convergence & Store Resilience

## Operational Guidance
- Run at least 3 Stolon Sentinels across failure domains backed by an odd-numbered HA etcd/K8s control plane so a single node loss never blocks leader election.
- Monitor stolonctl status for keeper health and convergence delays, ensuring synchronousReplication and minSynchronousStandbys match your RPO requirements.
