---
name: cp-subsystem-raft-and-lock-hygiene
description: Use Hazelcast CP Subsystem for strongly consistent locks and atomic longs without stalling cluster formation.
---
# CP Subsystem Raft Quorum & FencedLock Discipline

## Operational Guidance
- Size cp-member-count to an odd number (3, 5, or 7) with dedicated session-time-to-live-seconds and persistence enabled if locks must survive full restarts.
- Always release FencedLock in finally blocks and validate monotonic fencing tokens on downstream storage writes.
