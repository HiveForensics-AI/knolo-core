---
name: querier-cache-and-sql-alert-budgets
description: Size OpenObserve querier local NVMe cache and schedule bounded SQL/PromQL alerts without full scans.
---
# Querier Disk Caching & Bounded Real-Time Alerting

## Operational Guidance
- Give OpenObserve querier nodes fast local NVMe disk cache (ZO_MEMORY_CACHE_MAX_SIZE and ZO_DISK_CACHE_MAX_SIZE) so hot 24-hour dashboard panels read Parquet footers locally.
- Always include explicit _timestamp bounds and indexed partition columns in scheduled OpenObserve SQL alerts, and prefer real-time streaming alerts for simple pattern triggers over periodic historical scans.
