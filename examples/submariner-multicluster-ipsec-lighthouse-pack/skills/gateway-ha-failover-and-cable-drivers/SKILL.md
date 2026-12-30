---
name: gateway-ha-failover-and-cable-drivers
description: Label redundant Submariner Gateway nodes and choose WireGuard or Libreswan IPsec cable drivers cleanly.
---
# Redundant Submariner Gateway Failover & Cable-Driver Selection

## Operational Guidance
- Label at least two dedicated worker nodes per cluster with submariner.io/gateway=true so Submariner maintains an active/passive Gateway leader election that fails over cross-cluster tunnels within seconds during node upgrades.
- Prefer the wireguard or libreswan IPsec cable driver matched to compliance requirements and verify UDP NAT-T firewall ports (4500/UDP or 4871/UDP) stay open across cloud VPC security groups.
