---
name: ice-gathering-and-turn-fallback
description: Configure Trickle ICE, ephemeral TURN REST credentials, and TCP/TLS 443 fallback for enterprise NATs.
---
# ICE Candidate Trickling, TURN TLS 443 & NAT Traversal

## Reliable NAT Traversal
- Enable Trickle ICE and send candidates incrementally instead of waiting for full gathering completion, cutting call setup latency by 500-2000 ms.
- Provision TURN over UDP 3478 plus TURN over TLS (`turns:` on TCP 443) using time-limited HMAC REST credentials (RFC 8489 / Coturn static-auth-secret) so strict corporate firewalls do not blackhole media.
- Trigger `iceRestart: true` when `iceConnectionState` transitions to `disconnected` for more than 4 seconds or `failed`, rather than tearing down the entire PeerConnection immediately.
