---
name: topic-naming-and-loop-prevention
description: Prevent infinite MirrorMaker 2 active-active replication loops with explicit topic regexes and cycle detection.
---
# MirrorMaker 2 Loop Prevention & Replication Policy Design

## Operational Guidance
- Use MirrorMaker 2 (mirrormaker2) default source-cluster topic prefixing (us-east.orders) for active-active topologies so built-in cycle detection stops infinite bounce-back loops cleanly; reserve IdentityReplicationPolicy strictly for active-passive DR mirrors.
- Keep topic allowlists (topics) explicit and exclude internal Kafka, Connect, and Flink/Debezium scratch topics via topics.exclude so MirrorMaker 2 does not replicate ephemeral cluster metadata.
