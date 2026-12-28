---
name: realtime-upserts-and-heap-sizing
description: Partition Pinot upsert tables strictly by primary key and bound metadata TTL to prevent Server OOMs.
---
# Real-Time Upserts, Partition Alignment & Primary-Key Heap Ceilings

## Safe Upsert Operations
- Guarantee that upstream Kafka producers hash-partition strictly by the Pinot primary key (`StrictReplicaGroup` assignment) so every update for a given key lands on the same Server partition.
- Configure `metadataTTL` or `enableSnapshot: true` on large upsert tables so primary-key lookup hashmaps do not grow unboundedly across JVM heap.
