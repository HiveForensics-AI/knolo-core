---
name: fault-tolerant-execution-and-iceberg-maintenance
description: Run long ETL queries reliably and keep object-store metadata lean.
---
# Fault-Tolerant Exchange Spooling & Iceberg Table Maintenance

## Operational Guidance
- Use retry-policy=TASK with S3 exchange manager spooling for multi-hour Trino batch pipelines so single worker restarts do not abort the entire query.
- Schedule Iceberg optimize (compaction), expire_snapshots, and remove_orphan_files regularly to keep Trino split planning sub-second.
