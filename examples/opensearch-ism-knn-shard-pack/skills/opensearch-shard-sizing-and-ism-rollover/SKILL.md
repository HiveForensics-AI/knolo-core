---
name: opensearch-shard-sizing-and-ism-rollover
description: Prevent OpenSearch cluster-state bloat and JVM GC stalls by targeting 10-50 GB shards and automating ISM size-based rollovers.
---
# OpenSearch Shard Sizing & ISM Lifecycle Policies

## Shard Capacity Planning
- Target 10-50 GB per shard in `opensearch` (10-30 GB for latency-sensitive search, up to 50 GB for log analytics) and keep total shards per data node below `20 * heap_GB`.
- Attach Index State Management (ISM) rollover policies driven by `min_primary_shard_size` (e.g. `30gb`) rather than daily empty-index creation that causes thousands of tiny shards.
- Run `force_merge` (`max_num_segments: 1`) only on read-only rolled-over indices after removing write aliases.
