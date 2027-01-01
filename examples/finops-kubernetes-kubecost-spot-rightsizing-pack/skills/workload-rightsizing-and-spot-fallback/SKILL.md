---
name: workload-rightsizing-and-spot-fallback
description: Cut cluster compute waste 30%-50% without risking production SLOs.
---
# VPA Off-Mode Rightsizing & Spot-to-On-Demand Karpenter Fallback

## Operational Guidance
- Run VerticalPodAutoscaler in Off (recommendation) mode or Goldilocks/OpenCost reports to rightsize over-provisioned CPU/memory requests while keeping memory requests equal to limits for Guaranteed QoS on stateful workloads.
- Use Karpenter weighted NodePools prioritizing Spot capacity for stateless services with automatic On-Demand fallback and PodDisruptionBudgets.
