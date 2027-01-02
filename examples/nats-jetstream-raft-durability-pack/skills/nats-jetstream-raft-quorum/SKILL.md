---
name: nats-jetstream-raft-quorum
description: Stream replica sizing, R3/R5 Raft consensus durability, and storage placement rules for NATS JetStream clusters.
---

# NATS JetStream Raft Quorum & Stream Placement

## Core Invariants
- Always run odd replica counts (R=3 or R=5) for replicated JetStream streams and meta-group clusters so Raft elections cannot split-brain on symmetric partitions.
- Pin Storage: File for durable transactional streams; Storage: Memory drops un-replicated messages on full-cluster power loss and must be limited to ephemeral caches.
- Configure explicit Placement tags across distinct availability zones so a single AZ outage loses at most one Raft peer.
- Bound stream growth with MaxBytes, MaxMsgs, or MaxAge plus DiscardPolicy: DiscardNew on financial/audit streams so backpressure surfaces to publishers instead of silently evicting unconsumed records.

## Failure Modes & Runbook Checks
1. Meta-leader election storms: Check disk fsync latency (jetstream_fsync_duration_seconds) and keep JetStream store directories on dedicated NVMe volumes.
2. Stalled stream catch-up: Verify sync_interval and snapshot transfer bandwidth; never wipe store_dir on two peers simultaneously during recovery.
3. Unbounded consumer lag: Pair LimitsPolicy retention with dead-letter advisory subjects ($JS.EVENT.ADVISORY.CONSUMER.MAX_DELIVERIES).
