---
name: cloudflared-ha-tunnels-and-protocol
description: Eliminate public inbound attack surfaces with Cloudflare Tunnel by running >=2 cloudflared replicas across nodes and blocking all external ingress ports.
---
# Cloudflare Tunnel HA & Zero-Inbound Networking

## Connector Resilience
- Run at least **two** `cloudflared` connector replicas per tunnel on distinct hosts/AZs with `podAntiAffinity` so rolling updates or host reboots maintain 8 concurrent edge connections with zero downtime.
- Close all public inbound ports (`80`/`443`/`22`) on origin firewalls once traffic flows through `cloudflared`—tunnels open outbound-only connections to Cloudflare edge PoPs.
- Allow outbound UDP `7844` (QUIC) with TCP `7844` (HTTP/2) fallback and monitor `cloudflared_tunnel_ha_connections` via `--metrics 127.0.0.1:2000`.
