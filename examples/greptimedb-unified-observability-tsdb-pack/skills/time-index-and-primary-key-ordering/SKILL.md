---
name: time-index-and-primary-key-ordering
description: Design GreptimeDB tables with low-cardinality primary-key prefixes, inverted/fulltext indexes, and bounded TTL.
---
# Mito2 Schema Design, Primary-Key Ordering & TTL

## Operational Guidance
- Order PRIMARY KEY columns from lowest to highest cardinality (e.g. tenant_id, service, region, host) and keep high-cardinality IDs (trace_id, request_id) out of the primary key—attach SKIPPING or FULLTEXT indexes to them instead.
- Always declare table-level ttl = '30d' and explicit TIME INDEX precision (TIMESTAMP(3) or TIMESTAMP(6)) at creation time so expired Parquet SSTs drop cleanly without full-table deletes.
