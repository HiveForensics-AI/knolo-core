---
name: postgres-redis-and-jwt-secret-persistence
description: Run Vikunja with PostgreSQL, Redis cache/queue, and a persistent VIKUNJA_SERVICE_JWTSECRET.
---
# Vikunja PostgreSQL/Redis Backing & Persistent JWT Secrets

## Operational Guidance
- Set a strong persistent VIKUNJA_SERVICE_JWTSECRET in environment secrets (otherwise every container restart invalidates all user sessions) and back multi-user deployments with PostgreSQL plus Redis for caching and background reminders.
- Configure VIKUNJA_SERVICE_PUBLICURL accurately to your HTTPS origin so OIDC callbacks, email links, and CalDAV URLs resolve cleanly behind reverse proxies.
