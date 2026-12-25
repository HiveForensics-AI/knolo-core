---
name: polars-streaming-engine-and-sink
description: Process datasets larger than RAM in Polars using streaming collection, sink_parquet, and explicit schema declarations.
---
# Out-of-Core Streaming & Bounded Memory Sinks

## Large-Dataset Patterns
- Use `lf.sink_parquet(out_path)` or `lf.collect(engine='streaming')` for multi-gigabyte aggregations and joins that exceed container memory limits.
- Pass explicit `schema` / `schema_overrides` on CSV and NDJSON scans so schema inference never reads inconsistent types across shards or panics mid-stream.
- Partition outputs by low-cardinality keys (e.g. `date`) and target 128-512 MB Parquet row groups for optimal downstream scans.
