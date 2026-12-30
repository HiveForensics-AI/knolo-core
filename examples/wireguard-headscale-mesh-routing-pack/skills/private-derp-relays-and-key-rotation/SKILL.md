---
name: private-derp-relays-and-key-rotation
description: Operate redundant private DERP relays with TLS verification and zero-downtime WireGuard node key rotation.
---
# Private DERP Fallback & Coordinate Server High Availability

## Operational Guidance
- Deploy at least two geographically separated private DERP servers (`--verify-clients`) over port 443 + UDP 3478 STUN so peers behind strict corporate UDP-blocking firewalls fall back cleanly without routing through public relays.
- Back up the Headscale Noise private key and SQLite/PostgreSQL database on every policy change, and monitor `headscale_nodes_online` alongside DERP vs. direct-peer ratios to catch firewall regressions quickly.
