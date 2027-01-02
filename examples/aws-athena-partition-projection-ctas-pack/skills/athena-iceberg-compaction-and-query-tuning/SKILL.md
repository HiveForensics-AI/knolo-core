---
name: athena-iceberg-compaction-and-query-tuning
description: Keep AWS Athena Engine v3 queries fast on Iceberg tables with scheduled OPTIMIZE/VACUUM, large-table-left joins, and approximate aggregations.
---
# Engine v3 Query Tuning & Iceberg Hygiene

## Query & Table Maintenance
- On Athena-managed Apache Iceberg tables, schedule periodic `OPTIMIZE db.tbl REWRITE DATA USING BIN_PACK` and `VACUUM db.tbl` so streaming updates/deletes do not accumulate thousands of small Parquet files and delete vectors.
- Use `approx_distinct(user_id)` and `approx_percentile(latency, 0.99)` instead of exact `COUNT(DISTINCT ...)` on billion-row logs to cut memory pressure and avoid `Query exhausted resources` errors.
- Never run global `ORDER BY` without `LIMIT` on huge result sets, and verify Athena Engine Version 3 is active on all Workgroups.
