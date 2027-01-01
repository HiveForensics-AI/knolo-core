---
name: external-traffic-policy-local-and-ecmp
description: Preserve client source IPs and avoid cross-node SNAT hops.
---
# externalTrafficPolicy: Local & Resilient ECMP Hashing

## Operational Guidance
- Set externalTrafficPolicy: Local on ingress LoadBalancer Services so MetalLB advertises the VIP exclusively from nodes hosting ready ingress pods.
- Verify symmetric 5-tuple ECMP hashing on upstream routers so TCP flows do not flap across backends during node additions.
