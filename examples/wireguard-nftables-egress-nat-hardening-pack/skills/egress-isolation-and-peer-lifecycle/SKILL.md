---
name: egress-isolation-and-peer-lifecycle
description: Prevent compromised VPN endpoints from pivoting across internal subnets.
---
# Default-Deny nftables Forwarding & Automated Stale Peer Pruning

## Operational Guidance
- Enforce default-deny nftables forward chains on WireGuard gateways allowing only explicit peer IP-to-service-port rules rather than flat subnet routing.
- Audit wg show latest-handshakes continuously and revoke keys for inactive or decommissioned hosts via automated configuration sync.
