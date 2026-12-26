---
name: influxdb-series-cardinality-and-schema
description: Prevent InfluxDB OOMKills and slow queries by storing UUIDs/request IDs as fields rather than indexed tags and monitoring series cardinality.
---
# InfluxDB Schema Design & Cardinality Control

## Schema Invariants
- Never place unbounded or high-cardinality values (`request_id`, `user_id`, `trace_id`, raw URLs, timestamps) into `influxdb` **tags**—every unique `(measurement, tag-set)` pair creates a new indexed series that consumes RAM and slows `SHOW SERIES` / query planning.
- Put only low-cardinality grouping/filter dimensions (`env`, `region`, `service`, `host`) in tags and put numeric values plus high-cardinality identifiers in **fields**.
- Enforce explicit per-bucket/per-DB cardinality alerts (e.g. keeping active series per node under tested RAM ceilings) and avoid encoding metadata inside measurement names.
