---
name: multi-service-deployment-split
description: Deploy Baserow as separate backend, web-frontend, celery, and celery-export services instead of all-in-one.
---
# Production Multi-Service Split & Dedicated Export Workers

## Operational Guidance
- Move off the all-in-one Baserow container in production to dedicated backend (ASGI/WSGI), web-frontend (Nuxt), celery (default real-time tasks), and celery-export-worker pods so heavy CSV/JSON exports never stall live WebSocket edits.
- Keep PostgreSQL max_connections sized cleanly behind PgBouncer (session mode where required for Baserow dynamic user-table DDL) and monitor Celery queue backlogs in Redis.
