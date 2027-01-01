---
name: vschema-shard-keys-and-query-planning
description: Keep OLTP queries routed to single shards at scale.
---
# VSchema Primary Vindex Selection & Scatter-Query Prevention

## Operational Guidance
- Choose high-cardinality immutable tenant or user IDs for the primary Vindex (xxhash or unicode_loose_md5) and declare lookup vindexes only for secondary access paths.
- Alert on VTGate scatter query metrics so accidental cross-shard full scans are caught in staging before production rollout.
