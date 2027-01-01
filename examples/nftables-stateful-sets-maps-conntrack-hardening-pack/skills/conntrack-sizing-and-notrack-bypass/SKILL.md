---
name: conntrack-sizing-and-notrack-bypass
description: Prevent nf_conntrack table full packet drops on high-PPS routers and DNS servers.
---
# Conntrack Sizing & raw-table notrack Bypass

## Operational Guidance
- Tune net.netfilter.nf_conntrack_max and hashsize proportionally on busy gateways and monitor /proc/sys/net/netfilter/nf_conntrack_count.
- Use raw prerouting/output notrack rules for stateless high-volume UDP DNS or BGP peers where stateful tracking only wastes memory.
