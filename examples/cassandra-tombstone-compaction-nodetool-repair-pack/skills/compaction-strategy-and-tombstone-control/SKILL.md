---
name: compaction-strategy-and-tombstone-control
description: Stop read timeouts caused by excessive TTL expirations and null writes.
---
# TWCS/LCS Selection & Tombstone Threshold Prevention

## Operational Guidance
- Assign TimeWindowCompactionStrategy (TWCS) with matching TTLs to immutable time-series tables and LeveledCompactionStrategy (LCS) to update-heavy read-latency-sensitive tables.
- Avoid writing explicit NULL values in prepared inserts (use UNSET) so Cassandra does not generate silent tombstones that trip tombstone_warn_threshold.
