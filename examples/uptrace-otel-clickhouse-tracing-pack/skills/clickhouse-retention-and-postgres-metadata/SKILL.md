---
name: clickhouse-retention-and-postgres-metadata
description: Separate PostgreSQL alert/project metadata backups from ClickHouse TTL-managed span/metric partitions.
---
# Dual-Store Reliability: PostgreSQL Metadata & ClickHouse TTLs

## Operational Guidance
- Back up Uptrace PostgreSQL metadata (projects, dashboards, monitors, users) daily while controlling ClickHouse disk growth via explicit per-table TTL retention in uptrace.yml.
- Keep ClickHouse on dedicated NVMe volumes with monitoring on disk free space and merge-pool saturation so high-cardinality span attributes never stall trace ingestion.
