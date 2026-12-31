---
name: vrrp-conntrack-sync-and-wireguard-vti
description: Pair VyOS routers with VRRP + conntrack-sync for stateful HA failover and route WireGuard tunnels with OSPF/BGP.
---
# Stateful VRRP/Conntrack-Sync HA & Dynamic WireGuard Routing

## Operational Guidance
- Run active-backup VyOS pairs with VRRP sync-groups, dedicated sync interfaces, and service conntrack-sync failover-mechanism vrrp so active TCP/NAT sessions survive router reboots seamlessly.
- Prefer routed WireGuard interfaces with AllowedIPs 0.0.0.0/0 and explicit MTU (1420) carrying FRR BGP/OSPF sessions for clean multi-path site-to-site failover.
