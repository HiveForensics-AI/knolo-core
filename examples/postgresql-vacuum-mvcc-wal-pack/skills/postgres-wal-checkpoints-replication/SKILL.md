---
name: postgres-wal-checkpoints-replication
description: Smoothing I/O spikes with checkpoint_completion_target, max_wal_size, and max_slot_wal_keep_size guardrails.
---

# PostgreSQL WAL Sizing, Checkpoints & Replication Slot Hygiene

## WAL & Replication Safeguards
- Set checkpoint_completion_target=0.9 and size max_wal_size so checkpoints are time-driven (checkpoint_timeout) rather than WAL-pressure-driven.
- Always cap max_slot_wal_keep_size on primaries running logical or physical replication slots: an abandoned CDC subscriber without a slot ceiling can fill pg_wal and crash the primary.
- Keep full_page_writes=on and synchronous_commit=on (or remote_apply for read-after-write replicas) on durable financial databases.
