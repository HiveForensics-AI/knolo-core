---
name: cache-stampede-and-singleflight
description: Stop thundering-herd origin collapses using per-key singleflight coalescing, jittered TTLs, and probabilistic early refresh.
---
# Cache Stampede Prevention: Singleflight, Lease Tokens & XFetch

## Thundering-Herd Protection
- Eliminate cache `stampede` bursts on popular keys by combining in-process `singleflight` request coalescing with jittered TTLs (`baseTTL * (1 + random(-0.15, 0.15))`) so batch-populated keys never expire simultaneously.
- Use probabilistic early recomputation (XFetch) or serve stale-while-revalidate copies while one lease-holder refreshes asynchronously in the background.
- Cache negative lookups (`NOT_FOUND` sentinel with short 15-60s TTL) or front lookups with a Bloom filter to protect databases from random-key cache penetration attacks.
