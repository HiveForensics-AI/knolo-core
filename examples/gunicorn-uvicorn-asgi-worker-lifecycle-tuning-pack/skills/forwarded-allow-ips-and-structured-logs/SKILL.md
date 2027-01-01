---
name: forwarded-allow-ips-and-structured-logs
description: Prevent X-Forwarded-For spoofing and correlate request IDs across proxy and Python workers.
---
# Trusted Proxy Headers & Structured JSON Access Logs

## Operational Guidance
- Restrict --forwarded-allow-ips strictly to the internal reverse-proxy CIDR instead of wildcard * when exposed to external networks.
- Emit structured JSON logs with request_id, status, duration_ms, and worker_pid, avoiding --reload in production containers.
