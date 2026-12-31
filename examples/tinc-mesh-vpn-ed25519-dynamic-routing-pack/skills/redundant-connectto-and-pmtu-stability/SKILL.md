---
name: redundant-connectto-and-pmtu-stability
description: Configure multiple ConnectTo anchor nodes and tune PMTU/ClampMSS for reliable cross-ISP mesh routing.
---
# Multi-Hub ConnectTo Resilience & PMTU/MSS Stability

## Operational Guidance
- Specify 2-3 geographically diverse public relay nodes in ConnectTo on every leaf so nodes still form direct UDP mesh shortcuts when possible and survive any single hub outage.
- Verify UDP port 655 reachability (confirming direct UDP via tinc info <node>) and configure ClampMSS = yes with explicit interface MTU to prevent silent large-packet stalls over PPPoE/mobile links.
