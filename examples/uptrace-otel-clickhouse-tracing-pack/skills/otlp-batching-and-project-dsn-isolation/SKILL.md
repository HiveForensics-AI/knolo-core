---
name: otlp-batching-and-project-dsn-isolation
description: Segment staging/prod projects by Uptrace DSN and batch OTLP gRPC exports with compression.
---
# Project DSN Isolation & Compressed OTLP gRPC Ingestion

## Operational Guidance
- Assign separate Uptrace project DSNs for production, staging, and load-test environments so synthetic load tests cannot pollute production service maps, error budgets, or retention quotas.
- Configure upstream OTel Collectors to export OTLP over gRPC with zstd/gzip compression and batch sizes of 1,000-4,000 spans so Uptrace writes wide ClickHouse blocks efficiently.
