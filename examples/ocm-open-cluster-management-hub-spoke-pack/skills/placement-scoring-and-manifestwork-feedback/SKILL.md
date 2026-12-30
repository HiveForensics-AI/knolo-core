---
name: placement-scoring-and-manifestwork-feedback
description: Schedule multi-cluster workloads dynamically with OCM Placement prioritizers and ManifestWork status feedback.
---
# Dynamic Placement Scoring & ManifestWork Status Feedback

## Operational Guidance
- Use OCM Placement CRDs with explicit label predicates, taints/tolerations, and AddOnPlacementScore prioritizers (such as available CPU/GPU headroom) instead of hardcoding static cluster names.
- Attach ManifestWork manifestConfigs feedbackRules (Ready replicas, LoadBalancer hostname, condition status) so Hub controllers verify real spoke rollout health without polling spoke API servers.
