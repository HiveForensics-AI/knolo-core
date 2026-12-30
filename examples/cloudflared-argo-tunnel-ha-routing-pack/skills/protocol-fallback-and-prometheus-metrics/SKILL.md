---
name: protocol-fallback-and-prometheus-metrics
description: Monitor cloudflared_tunnel_ha_connections and tune QUIC UDP buffers or HTTP/2 fallback behind strict firewalls.
---
# QUIC Buffer Tuning, Protocol Fallback & Metrics Alerting

## Operational Guidance
- Increase Linux net.core.rmem_max and wmem_max (>= 7500000 bytes) for QUIC transport, or pin --protocol http2 explicitly in egress-restricted networks where UDP 7844 is rate-limited or dropped.
- Scrape cloudflared --metrics on localhost:2000 and alert when cloudflared_tunnel_ha_connections drops below 4 per replica or cloudflared_tunnel_request_errors spikes.
