---
name: s3-ttl-tiering-and-query-quotas
description: Keep hot NVMe volumes fast while archiving older analytics partitions to S3 cheaply.
---
# S3 Cold Storage TTL Tiering & Per-User Memory Quotas

## Operational Guidance
- Configure storage_configuration disk policies moving partitions older than 30 days to S3 via table TTL ts + INTERVAL 30 DAY TO VOLUME 'cold_s3'.
- Enforce max_memory_usage, max_execution_time, and query_log retention in users.d/ profiles so ad-hoc BI queries cannot OOM-kill production ClickHouse nodes.
