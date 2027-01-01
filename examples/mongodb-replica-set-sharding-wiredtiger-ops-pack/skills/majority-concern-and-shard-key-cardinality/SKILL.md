---
name: majority-concern-and-shard-key-cardinality
description: Guarantee durable failovers and even shard distribution.
---
# Write Concern Majority & Chunk-Balancer Guardrails

## Operational Guidance
- Enforce w: majority with readConcern: majority (or linearizable where required) on financial/stateful writes so rolled-back primaries never drop acknowledged writes.
- Pick compound shard keys combining coarse locality with high-cardinality suffixes and schedule the chunk balancer window outside peak traffic.
