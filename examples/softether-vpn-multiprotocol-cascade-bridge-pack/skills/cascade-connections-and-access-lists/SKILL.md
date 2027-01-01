---
name: cascade-connections-and-access-lists
description: Link remote branch SoftEther hubs over TCP/443 SSL-VPN while enforcing packet-level ACL rules.
---
# Site-to-Site Cascade Connections & Hub Access Lists

## Operational Guidance
- Configure Virtual Hub Access Lists with explicit priority ordering to block lateral traffic between branch VLANs before enabling cascade auto-reconnect.
- Pin server certificates on cascade client connections and enable UDP Acceleration carefully only across stable NAT paths.
