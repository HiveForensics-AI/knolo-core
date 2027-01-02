---
name: metallb-external-traffic-policy-local
description: Preserve real client source IPs and eliminate extra east-west node hops in MetalLB using externalTrafficPolicy: Local paired with DaemonSet/anti-affine ingress.
---
# Client IP Preservation & Route Symmetry

## Traffic Hygiene
- Set `externalTrafficPolicy: Local` on Ingress/Gateway `LoadBalancer` Services so MetalLB BGP advertises the VIP **only** from nodes running healthy backend pods, preserving real client source IPs (no SNAT) and avoiding extra cross-node hops.
- Pair `externalTrafficPolicy: Local` with `podAntiAffinity` (or DaemonSet on edge nodes) so every BGP-peering edge node runs a local pod and traffic distributes evenly.
- Monitor `metallb_bgp_session_up` and `metallb_allocator_addresses_in_use_total` in Prometheus.
