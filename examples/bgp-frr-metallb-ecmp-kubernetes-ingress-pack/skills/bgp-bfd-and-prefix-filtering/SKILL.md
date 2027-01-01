---
name: bgp-bfd-and-prefix-filtering
description: Fail over bare-metal LoadBalancer VIPs in under 500ms without route leaks.
---
# BGP Peering with BFD Fast Failover & Strict Prefix-Lists

## Operational Guidance
- Enable BFD profiles on MetalLB and FRR BGP sessions (300ms receive/transmit, multiplier 3) so dead Kubernetes nodes withdraw /32 VIP routes sub-second instead of waiting for 90s BGP hold timers.
- Apply explicit outbound and inbound prefix-lists on ToR switches and FRR peers so nodes can only announce authorized service VIP ranges.
