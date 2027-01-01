---
name: mtu-pmtu-and-allowedips-routing
description: Prevent silent large-packet stalls over PPPoE/cloud tunnels and avoid overlapping AllowedIPs bugs.
---
# WireGuard MTU 1420/1280 Tuning & AllowedIPs Safety

## Operational Guidance
- Set interface MTU explicitly to 1420 (or 1380-1280 over PPPoE/IPv6/cloud encapsulation) and apply TCP MSS clamping on forwarded router links.
- Keep AllowedIPs non-overlapping per peer within each wg interface, or use Table = off with BIRD/FRR dynamic routing when multiple peers advertise overlapping prefixes.
