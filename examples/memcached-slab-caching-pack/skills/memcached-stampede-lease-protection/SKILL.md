# Memcached Cache Stampede & Dogpile Mitigation

## Operational Rules
- Use Memcached meta-protocol `mg` flags (`N<ttl>` vivify-on-miss and `W` win token) or client-side lease locks so only one worker recomputes an expired hot key while peers serve stale data or wait briefly.
- Apply jittered TTLs (for example `base_ttl * (0.85 + rand * 0.3)`) to bulk-populated keys so synchronized expirations never trigger simultaneous database spikes.
- Combine probabilistic early recomputation (XFetch) with negative caching (short TTLs for confirmed missing records) to shield upstream databases from penetration traffic.
- Separate volatile high-churn session caches from large read-heavy catalog caches onto distinct Memcached pools so churn in one workload cannot evict the other.

## Verification Checklist
- Simulate a hot-key expiration under concurrent load and confirm only one origin DB query fires.
- Verify cache hit ratio exceeds 95 percent on steady-state hot endpoints.\n