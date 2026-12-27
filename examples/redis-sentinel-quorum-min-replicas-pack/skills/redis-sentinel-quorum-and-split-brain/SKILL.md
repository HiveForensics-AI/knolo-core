---
name: redis-sentinel-quorum-and-split-brain
description: Minimize lost writes during network partitions in Redis Sentinel by deploying 3/5 Sentinels across failure domains and setting min-replicas-to-write.
---
# Redis Sentinel Quorum & Split-Brain Protection

## Failover Safety
- Deploy at least **3 independent** `sentinel` processes across separate hosts/AZs with `quorum = 2` (majority for ODOWN) so a single node or AZ outage never prevents failover or causes split-brain.
- On the Redis primary and replicas, configure `min-replicas-to-write 1` and `min-replicas-max-lag 10` so an isolated former master stops accepting writes within 10 seconds of losing replica connectivity, bounding maximum write loss during partitions.
- Never co-locate all 3 Sentinels on the same physical host or single VM.
