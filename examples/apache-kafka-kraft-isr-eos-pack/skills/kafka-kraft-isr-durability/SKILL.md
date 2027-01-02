---
name: kafka-kraft-isr-durability
description: Configuring Kafka KRaft controllers, replication.factor=3, min.insync.replicas=2, and acks=all to prevent silent data loss.
---

# Kafka KRaft Quorum, InSyncReplicas & Unclean Leader Election

## Zero-Data-Loss Durability Contract
- Set topic replication.factor=3 with min.insync.replicas=2 (InSyncReplicas quorum) and producer acks=all so every committed record survives any single broker or availability-zone outage.
- Keep unclean.leader.election.enable=false on transactional topics: allowing an out-of-sync follower to take leadership silently truncates committed offsets.
- Run 3 or 5 dedicated KRaft controller voters separated from heavy broker I/O so controller metadata Raft heartbeats do not stall during partition reassignments.
