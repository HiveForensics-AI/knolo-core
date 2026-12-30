---
name: wireguard-mtu-keepalive-and-roaming
description: Tune WireGuard interface MTU, PersistentKeepalive, and NAT hole-punching to avoid silent TLS stalls.
---
# WireGuard MTU Sizing & NAT Traversal Reliability

## Operational Guidance
- Clamp WireGuard interface MTU to `1280` (or `1420` minus PPPoE/GRE outer overhead) and enable TCP MSS clamping (`iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu`) so large TLS handshakes never blackhole behind restrictive path MTUs.
- Set `PersistentKeepalive = 25` only on peers behind stateful NAT/CGNAT that initiate outbound tunnels, keeping public ingress gateways stateless and avoiding unnecessary mobile battery drain.
