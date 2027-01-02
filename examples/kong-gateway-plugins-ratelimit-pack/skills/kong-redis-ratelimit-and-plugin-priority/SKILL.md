---
name: kong-redis-ratelimit-and-plugin-priority
description: Enforce accurate multi-node API rate limits in Kong using Redis policies with fault_tolerant fail-open/closed choices and explicit plugin precedence.
---
# Rate Limiting & Plugin Precedence

## Traffic Protection
- Configure Kong's `rate-limiting` plugin with `policy: redis` (never `local` across multi-replica clusters, which multiplies limits by pod count, and never `cluster` on PostgreSQL, which hammers the DB) and choose `fault_tolerant: true` (fail-open) vs `false` (fail-closed) intentionally per route.
- Understand Kong's static plugin execution priority (e.g. `bot-detection` -> `ip-restriction` -> `cors` -> `jwt`/`key-auth` -> `acl` -> `rate-limiting` -> `request-transformer`) so rate limits key cleanly on authenticated `consumer` IDs rather than NAT-shared IPs.
- Bound `request-size-limiting` on public routes to stop oversized payload memory exhaustion.
