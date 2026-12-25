---
name: redis-cluster-slots-failover
description: Safe HashSlotMigration, min-replicas-to-write fencing, and cluster-node-timeout tuning for Redis Cluster.
---

# Redis Cluster HashSlotMigration, Quorum Failover & Split-Brain Guards

## Slot Migration & Partition Safety
- Use hash tags (`{tenant_id}`) sparingly to colocate multi-key Lua/pipeline operations on one slot without creating hot shards that unbalance the 16,384-slot keyspace.
- During HashSlotMigration, throttle MIGRATE batch sizes and verify zero stuck IMPORTING/MIGRATING states (`redis-cli --cluster check`) before promoting replicas.
- Configure min-replicas-to-write 1 and min-replicas-max-lag 10 on durability-sensitive shards so an isolated primary stops accepting writes that would be lost after failover.
