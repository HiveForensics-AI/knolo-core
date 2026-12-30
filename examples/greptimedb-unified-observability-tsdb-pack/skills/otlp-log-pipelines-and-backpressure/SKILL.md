---
name: otlp-log-pipelines-and-backpressure
description: Parse semi-structured logs with GreptimeDB Pipelines at ingest and batch writes to avoid small-file write amplification.
---
# Declarative Ingest Pipelines & Batched Write Discipline

## Operational Guidance
- Use GreptimeDB YAML Pipelines (POST /v1/events/pipelines/<name>) to extract structured timestamp, severity, and trace fields at ingest time rather than querying raw JSON blobs at read time.
- Batch OTLP metrics/logs and Prometheus remote-write payloads (>= 1,000 rows per request) and tune mito.max_background_flushes / mito.write_buffer_size to prevent L0 SST compaction debt.
