---
name: redis-sentinel-timers-and-client-discovery
description: Ensure smooth automatic Redis failovers by tuning down-after-milliseconds, replica-priority, and using Sentinel-native client drivers instead of static IPs.
---
# Failover Timing & Client Discovery

## Client & Timer Hygiene
- Connect applications through Sentinel-aware drivers (ioredis, Lettuce, go-redis, redis-py `Sentinel`) seeded with all Sentinel endpoints rather than pointing apps at a hardcoded primary IP or stale DNS.
- Tune `down-after-milliseconds` (e.g. `5000–10000` ms) above normal RDB/AOF fork pauses to avoid flapping failovers, and set `replica-priority 0` on disaster-recovery or analytics replicas that must never be promoted to master.
- Persist writable `sentinel.conf` on disk because Sentinel dynamically rewrites its config file with discovered peers and epoch state.
