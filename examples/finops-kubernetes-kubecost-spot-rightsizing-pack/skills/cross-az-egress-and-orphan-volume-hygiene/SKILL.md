---
name: cross-az-egress-and-orphan-volume-hygiene
description: Eliminate silent cloud data-transfer bills and unattached EBS/PD sprawl.
---
# Topology-Aware Routing for Cross-AZ Egress & Orphaned Disk Cleanup

## Operational Guidance
- Enable Kubernetes Topology Aware Hints / trafficDistribution: PreferClose on high-bandwidth internal Services (Prometheus, Kafka, caches) to slash cross-AZ transfer charges.
- Audit unattached PersistentVolumes, stale EBS snapshots, and idle LoadBalancers weekly via automated FinOps reports.
