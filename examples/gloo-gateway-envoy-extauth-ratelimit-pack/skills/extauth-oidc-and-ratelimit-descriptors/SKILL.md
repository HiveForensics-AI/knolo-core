---
name: extauth-oidc-and-ratelimit-descriptors
description: Enforce fail-closed Gloo ExtAuth OIDC/OPA checks and Redis-backed RateLimit descriptors on public APIs.
---
# Fail-Closed ExtAuth OIDC/OPA & Distributed Rate-Limit Descriptors

## Operational Guidance
- Configure Gloo ExtAuth AuthConfigs (OIDC, API key, JWT, or OPA Rego) with explicit failureModeAllow=false on sensitive endpoints and scale the extauth Deployment across availability zones with PodDisruptionBudgets.
- Define structured RateLimitConfig descriptors matching authenticated user/tenant headers and route actions backed by HA Redis so abusive callers are throttled at Envoy before hitting backend services.
