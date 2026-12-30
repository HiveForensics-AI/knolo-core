---
name: multi-replica-ha-and-graceful-shutdown
description: Run at least two cloudflared replicas across availability zones with PodDisruptionBudgets and graceful drain.
---
# Multi-Replica cloudflared HA & Zero-Drop Pod Draining

## Operational Guidance
- Deploy at least two cloudflared replicas sharing the same remotely managed tunnel token across separate zones/nodes so each replica maintains four independent edge connections without single-host SPOF.
- Set grace-period (30s) and Kubernetes terminationGracePeriodSeconds (45s) alongside a preStop sleep so Cloudflare edge drains in-flight requests to sibling replicas before a pod exits.
