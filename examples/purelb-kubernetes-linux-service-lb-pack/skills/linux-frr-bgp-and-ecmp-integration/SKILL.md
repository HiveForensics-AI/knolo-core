---
name: linux-frr-bgp-and-ecmp-integration
description: Pair PureLB kube-lb0 host routes with FRR/BIRD BGP daemons for native Linux ECMP load balancing.
---
# Native Linux Routing, FRR/BIRD BGP & ECMP Failover

## Operational Guidance
- Let PureLB manage Linux kube-lb0 interface addresses while standard host routing daemons (FRR or BIRD) redistribute connected /32 VIPs over BGP with BFD to top-of-rack switches, avoiding bespoke in-cluster BGP stacks.
- Set externalTrafficPolicy: Local on ingress Services when client source IP preservation and single-hop routing matter, ensuring PureLB withdraws kube-lb0 routes automatically on nodes with zero local ready endpoints.
