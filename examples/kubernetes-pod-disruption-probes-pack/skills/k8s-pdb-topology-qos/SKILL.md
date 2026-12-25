---
name: k8s-pdb-topology-qos
description: Preventing node-drain deadlocks with safe PDB budgets, multi-AZ topologySpreadConstraints, and CPU/memory sizing.
---

# Kubernetes PodDisruptionBudgets, Topology Spread & Guaranteed QoS

## Availability & Scheduling Guards
- Never attach a PDB with `minAvailable: 1` (or `maxUnavailable: 0`) to a 1-replica Deployment: it permanently blocks cluster autoscaler drains and node upgrades. Pair PDBs with `replicas >= 2` and `topologySpreadConstraints` across `topology.kubernetes.io/zone`.
- Always set `requests.memory == limits.memory` on latency-sensitive workloads to avoid silent OOMKill priority drops, and avoid overly tight CPU limits that cause CFS quota throttling.
