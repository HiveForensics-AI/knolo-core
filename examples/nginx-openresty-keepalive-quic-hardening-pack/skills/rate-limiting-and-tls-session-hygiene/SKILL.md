---
name: rate-limiting-and-tls-session-hygiene
description: Absorb spiky clients gracefully while capping abusive IPs.
---
# limit_req_zone Leaky-Bucket Controls & TLS 1.3 Tuning

## Operational Guidance
- Use limit_req_zone with burst=20 nodelay and limit_req_status 429 so legitimate page bursts pass immediately while sustained floods get rejected.
- Set worker_processes auto, worker_rlimit_nofile >= 65535, and disable ssl_session_tickets unless rotating ticket keys securely across edge nodes.
