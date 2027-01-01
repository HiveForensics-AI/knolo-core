---
name: tun-auto-route-and-loop-prevention
description: Configure sing-box TUN inbounds with strict_route, auto_detect_interface, and subnet exclusions to avoid loopback storms on Linux and macOS gateways.
---
# TUN Interface, Auto-Route & Routing Loop Prevention

## Operational Guidance
- Enable auto_detect_interface or bind explicit default_interface on multi-homed Linux routers so sing-box outbound sockets never loop back into the TUN device.
- Exclude RFC1918 LAN CIDRs and local DNS servers via route_exclude_address and keep stack set to mixed or system when running under systemd with CAP_NET_ADMIN.
