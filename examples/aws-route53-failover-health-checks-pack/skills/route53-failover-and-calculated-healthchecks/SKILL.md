---
name: route53-failover-and-calculated-healthchecks
description: Prevent Route 53 failover flapping and cascading regional outages using calculated health checks, shallow /health endpoints, and CloudWatch-backed alarms.
---
# Route 53 Health Checks & Failover Design

## Failover Invariants
- Back `route53` regional failover policies with **Calculated Health Checks** (or CloudWatch Alarm health checks requiring multiple independent signals / N-of-M regions unhealthy) rather than a single shallow HTTP probe that can trigger split-brain failovers on a transient blip.
- Point HTTP health checks at a dedicated fast endpoint verifying core local readiness without querying slow third-party APIs; avoid depending on the exact same regional control plane that is failing (use Route 53 Application Recovery Controller / ARC data-plane routing controls for Tier-0 failover).
- Keep `EvaluateTargetHealth: true` on Alias records targeting ALBs/CloudFront in failover/weighted trees, and always test failover paths quarterly.
