---
name: private-moons-and-direct-p2p-nat-traversal
description: Deploy self-hosted ZeroTier Moons for low-latency regional relays and open UDP 9993 to maximize direct peer paths.
---
# Self-Hosted Moons, UDP 9993 Direct Paths & MTU Alignment

## Operational Guidance
- Open UDP 9993 on edge firewalls where possible so peers establish direct encrypted VL1 tunnels rather than falling back to public root relay servers, verifying paths with zerotier-cli peers.
- Deploy private Moons (or self-hosted ztnet/ZeroTier controller) inside your own cloud regions for predictable relay latency and air-gapped control-plane sovereignty.
