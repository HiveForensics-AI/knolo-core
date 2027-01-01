---
name: nodepool-diversification-and-spot-fallback
description: Cut Kubernetes compute spend 60%+ while surviving Spot capacity reclaims gracefully.
---
# Multi-Family Spot Diversification & Interruption Queues

## Operational Guidance
- Broaden NodePool instance-family and instance-generation requirements across 10+ compatible EC2 families and wire AWS SQS Spot Interruption Queue handling for 2-minute graceful drains.
- Keep critical stateful databases and Karpenter controller pods pinned to on-demand NodePools with PodDisruptionBudgets and topologySpreadConstraints.
