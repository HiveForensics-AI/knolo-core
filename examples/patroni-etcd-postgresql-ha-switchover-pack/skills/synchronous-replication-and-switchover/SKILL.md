---
name: synchronous-replication-and-switchover
description: Guarantee zero committed transaction loss during planned maintenance.
---
# Synchronous Commit Quorum & Controlled Switchover Drills

## Operational Guidance
- Set synchronous_mode: true and synchronous_mode_strict: false in Patroni dynamic config so writes wait for one healthy sync standby without stalling completely during single-node maintenance.
- Validate planned switchovers with patronictl switchover --scheduled and confirm lag stays at 0 bytes across HAProxy /primary health checks.
