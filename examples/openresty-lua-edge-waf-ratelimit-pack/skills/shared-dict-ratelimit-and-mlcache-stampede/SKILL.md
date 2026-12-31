---
name: shared-dict-ratelimit-and-mlcache-stampede
description: Use resty.limit.req/count and resty.mlcache to enforce distributed-safe edge rate limits without cache stampedes.
---
# Atomic lua_shared_dict Rate Limiting & L1/L2 mlcache Hygiene

## Operational Guidance
- Size lua_shared_dict zones with headroom and use lua-resty-limit-traffic (resty.limit.req / resty.limit.count) rather than ad-hoc get/set pairs that race under concurrent worker load.
- Layer lua-resty-mlcache (worker LRU + shared_dict + mutex single-flight callback) for JWT JWKS and route table lookups so cold-cache bursts never stampede Redis or Postgres.
