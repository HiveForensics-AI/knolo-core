---
name: timescaledb-native-compression-tuning
description: Achieve 90%+ storage savings in TimescaleDB without hurting query latency by tuning compress_segmentby, compress_orderby, and compression age.
---
# Native Columnar Compression Design

## Compression Policies
- Choose `timescaledb.compress_segmentby` columns matching equality predicates in 90% of queries (such as `tenant_id, device_id`) while keeping at least 1,000 rows per segment for strong delta/gorilla compression.
- Set `timescaledb.compress_orderby = 'ts DESC'` to align compressed batches with latest-value and time-range scans.
- Schedule `add_compression_policy` older than your late-arriving data window so out-of-order writes land in uncompressed hot chunks before compression.
