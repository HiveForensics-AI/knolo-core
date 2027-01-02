---
name: es-mapping-explosion-keywords
description: Stopping unbounded field creation with MappingExplosionGuard, dynamic: strict/false, flattened fields, and index.mapping.total_fields.limit.
---

# Elasticsearch MappingExplosionGuard, Explicit Templates & Keyword vs Text

## Preventing Cluster State Collapse
- Enforce MappingExplosionGuard in every index template: set `dynamic: false` or `strict` on untrusted JSON payloads, map arbitrary key-value bags as `flattened` (never dynamic object subfields), and keep `index.mapping.total_fields.limit` conservative (<= 1,000).
- Map IDs, status codes, and filterable enums strictly as `keyword` (not `text` with duplicate `.keyword` multi-fields) to cut disk and JVM heap usage.
