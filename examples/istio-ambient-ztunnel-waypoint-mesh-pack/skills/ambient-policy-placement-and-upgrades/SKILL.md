---
name: ambient-policy-placement-and-upgrades
description: Bind L4 AuthorizationPolicies to workloads and L7 policies to Waypoints via targetRefs cleanly.
---
# L4 vs L7 Policy Placement & In-Place ztunnel Upgrades

## Operational Guidance
- Target L4 identity policies directly at workloads (enforced by ztunnel) while attaching HTTP method/path/header policies via targetRefs to the Waypoint Gateway, preventing ambiguous enforcement gaps.
- Upgrade istiod, istio-cni, ztunnel, and Waypoint proxies in documented canary order while monitoring ztunnel_connections_opened_total and HBONE handshake errors across nodes.
