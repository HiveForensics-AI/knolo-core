---
name: carp-failover-pfsync-and-outbound-nat
description: Configure pfSense CARP VIPs with Manual Outbound NAT mapped to the WAN CARP VIP for seamless failover.
---
# CARP Active-Standby HA & Deterministic Outbound NAT

## Operational Guidance
- Switch Outbound NAT to Manual (or Hybrid) mode and bind LAN/VLAN egress translations to the WAN CARP Virtual IP rather than the primary physical interface IP so active TCP connections survive firewall failover.
- Isolate pfsync and XMLRPC configuration sync on a dedicated direct sync interface with explicit firewall rules restricting sync traffic to the peer's static IP.
