---
name: partitioned-preaggregations-and-refresh-keys
description: Partition Cube Store pre-aggregations by time granularity and tie refreshKey to real ETL watermarks.
---
# Partitioned Pre-Aggregations & Watermark Refresh Keys

## Operational Guidance
- Define partition_granularity (day/month) and explicit build_range_start/build_range_end on high-volume Cube pre-aggregations so Cube Store rebuilds only hot recent partitions instead of scanning multi-year warehouse history.
- Use SQL-based refresh_key queries checking ETL completion timestamps (rather than short blind every: 1 minute intervals) to eliminate unnecessary Snowflake/BigQuery wakeups.
