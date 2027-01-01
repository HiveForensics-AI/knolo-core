---
name: ha-subnet-routers-and-derp-visibility
description: Ensure failover resilience and avoid accidental relay-bound throughput bottlenecks.
---
# High-Availability Subnet Routers & Direct NAT Traversal Checks

## Operational Guidance
- Advertise identical VPC CIDRs from at least two Tailscale subnet routers so primary router restarts automatically fail over within seconds.
- Monitor direct vs DERP-relayed peer status (tailscale status) and open UDP 41641 on firewalls to maximize direct WireGuard throughput.
