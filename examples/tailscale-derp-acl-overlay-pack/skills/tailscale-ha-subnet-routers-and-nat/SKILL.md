---
name: tailscale-ha-subnet-routers-and-nat
description: Keep Tailscale mesh traffic direct and redundant with dual HA subnet routers, UDP GRO offload, and DERP diagnostics.
---
# HA Subnet Routers & Direct WireGuard Path Hygiene

## Networking Reliability
- Deploy at least two subnet routers advertising identical CIDR blocks for automatic primary/failover routing without manual route edits.
- Inspect `tailscale status` and `tailscale ping <peer>` when throughput drops: verify whether traffic is `direct` or relayed via `DERP`, and open inbound UDP `41641` on gateways to escape symmetric NAT relays.
- Enable Linux UDP Generic Receive Offload (`ethtool -K eth0 rx-udp-gro-forwarding on`) on Linux subnet routers and exit nodes to multiply throughput.
