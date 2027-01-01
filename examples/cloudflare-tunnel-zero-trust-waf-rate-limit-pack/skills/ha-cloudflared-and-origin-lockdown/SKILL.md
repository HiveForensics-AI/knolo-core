---
name: ha-cloudflared-and-origin-lockdown
description: Eliminate public origin IP exposure and bypass-based DDoS attacks.
---
# Multi-Replica cloudflared Tunnels & Zero-Inbound-Port Firewalls

## Operational Guidance
- Run at least two cloudflared replicas per tunnel across separate nodes/AZs with QUIC + HTTP/2 fallback and close all inbound 80/443 security-group ports to the public internet.
- Expose cloudflared Prometheus metrics (--metrics) and configure graceful shutdown (--grace-period 30s) during Kubernetes rolling updates.
