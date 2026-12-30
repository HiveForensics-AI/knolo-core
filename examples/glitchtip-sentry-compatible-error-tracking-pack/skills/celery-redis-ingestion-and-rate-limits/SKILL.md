---
name: celery-redis-ingestion-and-rate-limits
description: Decouple GlitchTip web ingestion from Celery background workers and cap noisy project event quotas.
---
# Async Celery Ingestion & Noisy-Project Event Quotas

## Operational Guidance
- Run GlitchTip web replicas (gunicorn/uvicorn) separately from Celery worker and beat pods backed by Redis so sudden frontend exception storms buffer cleanly instead of timing out API responses.
- Set per-organization or per-project event throttle limits and client-side sampleRate/ignoreErrors filters so third-party browser extension errors do not saturate Celery queues.
