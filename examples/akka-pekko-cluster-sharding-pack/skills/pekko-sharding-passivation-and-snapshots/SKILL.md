---
name: pekko-sharding-passivation-and-snapshots
description: Keep Pekko/Akka Cluster Sharding memory bounded and recovery fast with 10x shard-to-node ratios, passivation limits, and periodic snapshots.
---
# Sharding Sizing, Passivation & Persistence

## Entity Lifecycle
- Set `number-of-shards` to roughly `10 * max_expected_nodes` (and remember it is immutable once persisted in shard state) so rebalancing distributes load smoothly.
- Configure active entity passivation (`passivate-idle-entity-after` + `remember-entities = off` unless strict restart recreation is needed) so millions of inactive entities do not OOM cluster nodes.
- Pair `EventSourcedBehavior` with `RetentionCriteria.snapshotEvery(numberOfEvents = 100, keepNSnapshots = 2)` so entity recovery never replays tens of thousands of historical events.
