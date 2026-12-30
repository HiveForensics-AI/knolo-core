---
name: ha-network-routers-and-split-dns
description: Deploy redundant NetBird routing peers with metric priorities and scoped internal split-DNS zones.
---
# High-Availability Subnet Routers & Scoped Split DNS

## Operational Guidance
- Attach at least two NetBird routing peers in a peer group for every private VPC CIDR with distinct route metrics and masquerade settings matched to upstream VPC route tables so single-router reboots fail over seamlessly.
- Scope NetBird custom DNS nameservers strictly to internal match domains (for example corp.internal) so public internet DNS traffic stays local and avoids unnecessary latency.
