---
name: shard-sizing-and-mapping-explosion-prevention
description: Eliminate cluster-state bloat and JVM heap pressure from oversharding.
---
# 10-50 GB Shard Targets & Strict Mapping Guardrails

## Operational Guidance
- Size OpenSearch primary shards between 10 GB and 50 GB using data streams and ISM rollover policies (max_primary_shard_size: 40gb) instead of rigid daily indices.
- Set index.mapping.total_fields.limit and disable dynamic mapping on unstructured user metadata blobs (use flattened/flat_object) to prevent mapping explosions.
