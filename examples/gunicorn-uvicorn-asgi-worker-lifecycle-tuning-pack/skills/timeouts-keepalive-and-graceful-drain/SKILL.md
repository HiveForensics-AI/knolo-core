---
name: timeouts-keepalive-and-graceful-drain
description: Prevent 502 Bad Gateway races between Nginx/ALB and Gunicorn/Uvicorn during deploys.
---
# Graceful Shutdown, Keep-Alive Alignment & Request Limits

## Operational Guidance
- Set Gunicorn/Uvicorn keepalive timeout slightly higher than the upstream load balancer idle timeout and match graceful_timeout to Kubernetes terminationGracePeriodSeconds.
- Enforce --limit-request-line, --limit-request-fields, and --limit-concurrency (on Uvicorn) so slow or oversized payloads fail fast with 4xx/503 instead of exhausting RAM.
