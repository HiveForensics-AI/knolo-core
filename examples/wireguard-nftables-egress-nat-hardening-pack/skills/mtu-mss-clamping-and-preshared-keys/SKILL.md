---
name: mtu-mss-clamping-and-preshared-keys
description: Eliminate stalled TLS handshakes over PPPoE/cloud tunnels and add symmetric PQ defense.
---
# MTU 1420 / TCP MSS Clamping & Post-Quantum Preshared Keys

## Operational Guidance
- Set WireGuard interface MTU carefully (1420 on standard 1500 Ethernet, 1380-1400 over PPPoE/overlay networks) and apply nftables tcp flags syn tcp option maxseg size set rt mtu clamping.
- Provision unique per-peer PresharedKey values alongside Curve25519 keys for defense-in-depth against harvest-now-decrypt-later threats.
