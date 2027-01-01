---
name: kubectl-argo-rollouts-and-traffic-plugins
description: Keep Envoy/Istio/NGINX traffic splits synchronized and recover degraded rollouts fast.
---
# Traffic Router Integration & Rollout Incident Triage

## Operational Guidance
- Verify trafficRouter plugin compatibility with your exact Ingress/Gateway API version in staging so setWeight updates never orphan VirtualServices or HTTPRoutes.
- Use kubectl argo rollouts get rollout <name> --watch, promote, and abort/undo during release triage.
