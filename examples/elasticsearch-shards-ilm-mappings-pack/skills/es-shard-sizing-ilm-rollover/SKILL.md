---
name: es-shard-sizing-ilm-rollover
description: Keeping primary shards between 10-50 GB via Data Streams and ILM max_primary_shard_size instead of tiny daily indices.
---

# Elasticsearch Shard Sizing, ILM Rollover & Oversharding Prevention

## Shard & Heap Hygiene
- Target 10-50 GB per primary shard and stay under ~20 shards per GB of JVM heap; creating hundreds of tiny 50 MB daily indices bloats cluster state and exhausts heap with segment metadata.
- Use Data Streams with ILM rollover (`max_primary_shard_size: 40gb`, `max_age: 30d`) and force-merge only read-only warm/cold indices down to 1 segment.
