---
name: denied-peer-ip-ssrf-hardening
description: Stop malicious WebRTC callers from using Coturn as a relay into localhost or internal cloud networks.
---
# Strict denied-peer-ip Rules to Block SSRF Pivoting

## Operational Guidance
- Configure no-loopback-peers, no-multicast-peers, and explicit denied-peer-ip blocks covering 10.0.0.0-10.255.255.255, 172.16.0.0-172.31.255.255, 192.168.0.0-192.168.255.255, 169.254.0.0-169.254.255.255, and fc00::/7.
- Whitelist only known media-server IPs via allowed-peer-ip when Coturn solely relays traffic to your own SFU (LiveKit/Jitsi/Mediasoup).
