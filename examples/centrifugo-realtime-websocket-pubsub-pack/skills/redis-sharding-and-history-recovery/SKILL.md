---
name: redis-sharding-and-history-recovery
description: Configure Centrifugo sharded Redis engine with bounded history_size and history_ttl for lossless reconnects.
---
# Sharded Redis PubSub Engine & Bounded Channel History Recovery

## Operational Guidance
- Back multi-node Centrifugo deployments with multiple Redis shards (or Redis Cluster / NATS) so channel pub/sub fanout scales linearly across hundreds of thousands of concurrent WebSocket/SSE clients.
- Enable history_size, history_ttl, and force_recovery per namespace strictly on channels needing lossless gap recovery (for example chat or order updates), keeping sizes bounded so Redis memory never grows unbounded.
