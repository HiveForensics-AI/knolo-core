---
name: v4-reactive-plans-and-rate-limit-backends
description: Enforce OAuth2/JWT/API-Key plans with shared Redis rate-limit repositories across horizontal Gateway pods.
---
# API Plan Security & Distributed Redis Rate-Limit Backing

## Operational Guidance
- Back Gravitee's rate-limit and quota policies with a dedicated low-latency Redis cluster instead of the management MongoDB/JDBC database so high-RPS edge throttling never overloads config storage.
- Validate OAuth2/JWT signatures locally using cached JWKS endpoints with strict aud/iss/scope assertions and configure circuit-breaker + endpoint health checks on every upstream backend group.
