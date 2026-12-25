---
name: partition-pruning-and-require-filter
description: Enforce partition filters, choose optimal clustering column order, and avoid full-table scans in BigQuery.
---
# BigQuery Partitioning, require_partition_filter & Clustering Order

## Partition & Cluster Design
- Enable `require_partition_filter = true` on all large time-series tables so accidental queries without a constant partition predicate fail immediately before scanning terabytes.
- Order up to 4 clustering columns from highest filter selectivity / common equality predicate to lowest (e.g. `tenant_id, event_type, user_id`) and avoid `SELECT *` on wide columnar tables.
- Use `maximum_bytes_billed` in client jobs and custom project/user quotas to enforce hard spend caps under on-demand pricing.
