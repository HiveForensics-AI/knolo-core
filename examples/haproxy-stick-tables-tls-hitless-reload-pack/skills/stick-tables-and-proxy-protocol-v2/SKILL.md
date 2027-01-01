---
name: stick-tables-and-proxy-protocol-v2
description: Stop Layer-7 abuse at the edge while preserving client IP visibility.
---
# Stick-Table Rate Limiting & PROXY Protocol v2 Preservation

## Operational Guidance
- Use HAProxy stick-tables tracking http_req_rate(10s) and conn_cur per client IP (synced across HA pairs via peers sections) to tarpit or reject 429 bursts automatically.
- Enable send-proxy-v2 only toward explicitly trusted backends and restrict accept-proxy to internal load-balancer CIDRs.
