---
name: scoped-plugins-and-redis-rate-limiting
description: Attach KongPlugin rate-limiting, CORS, and OIDC/JWT policies cleanly with Redis cluster sync.
---
# Scoped KongPlugins & Multi-Replica Redis Rate Limiting

## Operational Guidance
- Back Kong rate-limiting plugins with HA Redis (policy: redis) across horizontally scaled proxy pods rather than local in-memory counters so per-API-key quotas enforce accurately across replicas.
- Attach KongPlugins to specific HTTPRoutes, Services, or KongConsumerGroups rather than global KongClusterPlugins whenever policies contain endpoint-specific timeouts or request size caps.
