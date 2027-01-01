---
name: ingress-ifb-shaping-and-dscp-hygiene
description: Control asymmetric download queues and keep latency-sensitive control traffic prioritized.
---
# IFB Ingress Shaping & DSCP Priority Hygiene

## Operational Guidance
- Redirect ingress packets to an ifb0 virtual device when shaping inbound WAN bursts with CAKE ingress/nat flags.
- Audit DSCP markings at network boundaries so untrusted client traffic cannot self-mark EF/CS6 priority and starve legitimate control planes.
