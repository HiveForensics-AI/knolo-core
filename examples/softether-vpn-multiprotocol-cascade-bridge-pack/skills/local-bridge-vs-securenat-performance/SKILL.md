---
name: local-bridge-vs-securenat-performance
description: Avoid SecureNAT CPU bottlenecks and broadcast storms when bridging SoftEther Virtual Hubs to physical NICs.
---
# Local Bridge vs SecureNAT Throughput & Loop Prevention

## Operational Guidance
- Disable SecureNAT virtual DHCP/NAT when a SoftEther Virtual Hub is bridged via Local Bridge to a physical LAN interface, preventing duplicate DHCP offers and L2 packet loops.
- Prefer a dedicated tap device or dedicated secondary NIC with promiscuous mode enabled on Linux hosts so host-to-bridge routing remains predictable.
