---
name: ice-udp-turn-and-host-networking
description: Configure LiveKit hostNetwork UDP ranges, TCP fallback, and embedded TLS TURN for strict enterprise NATs.
---
# WebRTC UDP Port Sizing, Host Networking & TLS TURN Fallback

## Operational Guidance
- Run LiveKit SFU pods with hostNetwork: true (avoiding kube-proxy conntrack bottlenecks on high-PPS media streams), exposing dedicated UDP port ranges (50000-60000) plus RTC TCP fallback (7881) and TLS TURN on port 443 for corporate firewalls.
- Increase Linux kernel UDP socket buffers (net.core.rmem_max and wmem_max >= 16MB) on LiveKit media nodes so bursty 1080p video keyframes do not suffer kernel packet drops.
