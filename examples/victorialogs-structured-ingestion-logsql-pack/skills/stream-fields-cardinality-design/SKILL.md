---
name: stream-fields-cardinality-design
description: Choose low-cardinality _stream_fields in VictoriaLogs while keeping high-cardinality trace IDs as ordinary fields.
---
# VictoriaLogs Stream-Field Selection & High-Cardinality Safety

## Operational Guidance
- Include only stable infrastructure identifiers (app, env, namespace, host) in _stream_fields and keep trace_id, user_id, and request_id as regular JSON fields where VictoriaLogs indexes them without stream explosion.
- Set -retentionPeriod and -retention.maxDiskSpaceUsageBytes together so sudden debug-log storms evict oldest partitions predictably instead of filling the node filesystem.
