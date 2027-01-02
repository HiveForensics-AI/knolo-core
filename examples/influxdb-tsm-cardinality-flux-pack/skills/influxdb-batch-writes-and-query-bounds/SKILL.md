---
name: influxdb-batch-writes-and-query-bounds
description: Maximize InfluxDB ingest throughput and protect query stability with 5,000-line gzip batches, coarsest timestamp precision, and bounded Flux/SQL ranges.
---
# High-Throughput Ingestion & Query Safety

## Ingest & Query Rules
- Batch Line Protocol writes into `5,000–10,000` points per HTTP POST with `Content-Encoding: gzip` and sort tags lexicographically by key so the server skips per-line sorting.
- Pass the coarsest required timestamp `precision` (`s` or `ms` instead of `ns`) to dramatically improve delta/TSM timestamp compression.
- Require explicit bounded `range(start: ...)` / `WHERE time >= ...` clauses plus `aggregateWindow` / `GROUP BY time(...)` on all dashboard queries so users cannot scan full raw buckets.
