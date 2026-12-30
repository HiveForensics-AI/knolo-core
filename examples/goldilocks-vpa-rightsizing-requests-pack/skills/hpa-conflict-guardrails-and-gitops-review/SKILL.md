---
name: hpa-conflict-guardrails-and-gitops-review
description: Prevent VPA/HPA metric conflicts and apply Goldilocks rightsizing deltas via GitOps pull requests.
---
# HPA Metric Conflict Avoidance & GitOps Rightsizing Reviews

## Operational Guidance
- Never switch Goldilocks-managed VPAs to Auto mode on Deployments already controlled by CPU/memory HorizontalPodAutoscalers; keep VPA in recommendation mode and review request changes via GitOps PRs.
- Track cluster-wide CPU/memory request-to-usage ratios before and after each rightsizing sprint so savings translate into smaller autoscaler node pools rather than idle reserved capacity.
