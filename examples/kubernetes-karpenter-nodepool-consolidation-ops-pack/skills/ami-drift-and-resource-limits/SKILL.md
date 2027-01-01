---
name: ami-drift-and-resource-limits
description: Prevent runaway scale-outs and roll new EKS AMIs safely.
---
# Controlled AMI Drift Upgrades & Cluster CPU/Memory Caps

## Operational Guidance
- Set explicit limits.cpu and limits.memory on every Karpenter NodePool so a buggy HPA or job storm cannot spin up unlimited cloud spend.
- Pin amiSelectorTerms to tested EKS AMI aliases or tags and monitor karpenter_nodeclaims_disrupted_total during planned drift rollouts.
