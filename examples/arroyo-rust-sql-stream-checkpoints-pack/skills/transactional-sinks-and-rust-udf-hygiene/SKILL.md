---
name: transactional-sinks-and-rust-udf-hygiene
description: Configure Arroyo Delta/Iceberg/Kafka sinks for exactly-once or idempotent writes and keep Rust UDFs fast.
---
# Idempotent Sink Configuration & High-Throughput Rust UDFs

## Operational Guidance
- Tune Arroyo Parquet/Delta/Iceberg file-system sink rollover_seconds and target_file_size (64-128 MB) so streaming pipelines produce query-efficient lakehouse files aligned with checkpoint commits.
- Keep custom Rust/Python UDFs stateless, allocation-light, and free of blocking synchronous network I/O (or use async UDFs with strict concurrency/timeout limits) so worker tasks maintain line-rate throughput.
