---
name: mergetree-ordering-and-too-many-parts
description: Prevent Too Many Parts failures and achieve 10x compression and query speed.
---
# MergeTree ORDER BY/PARTITION BY & Batch Insert Discipline

## Operational Guidance
- Batch inserts to >= 10,000-100,000 rows per request (or enable async_insert=1 with wait_for_async_insert=1) and partition tables coarsely by toYYYYMM(ts) rather than high-cardinality keys.
- Order MergeTree PRIMARY KEY / ORDER BY from lowest-cardinality filter columns to highest-cardinality timestamp columns for optimal granule skipping and ZSTD compression.
