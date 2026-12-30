---
name: selective-l7-waypoint-proxies
description: Deploy Istio Waypoint Envoy proxies selectively only for namespaces or services needing L7 HTTP routing.
---
# Selective L7 Waypoint Proxies & Latency/Cost Economy

## Operational Guidance
- Keep pure L4 TCP/mTLS namespaces on ztunnel alone (zero Envoy overhead) and deploy Kubernetes Gateway-based Istio Waypoint proxies strictly for services requiring HTTP path routing, retries, canary splits, or L7 JWT/header AuthorizationPolicies.
- Attach PodDisruptionBudgets, HPA autoscaling, and explicit CPU/memory requests to Waypoint Gateway Deployments because a shared namespace Waypoint sits on the L7 critical path for all enrolled services.
