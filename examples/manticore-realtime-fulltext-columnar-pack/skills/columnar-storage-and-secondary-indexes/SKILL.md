---
name: columnar-storage-and-secondary-indexes
description: Enable Manticore Columnar Library and secondary indexes for high-cardinality filtering without blowing RAM.
---
# Columnar Attribute Storage & Secondary Index Filtering

## Operational Guidance
- Use engine='columnar' on large analytical or wide-attribute tables so Manticore stores attributes on disk instead of pinning every row's metadata in RAM, while keeping secondary indexes active for selective range/equality filters.
- Inspect SHOW META and SHOW PROFILE on slow SQL/JSON search queries to confirm filter predicates hit secondary indexes rather than full-table scans.
