---
name: airbyte-schema-drift-and-sync-modes
description: Stop upstream source column renames from silently breaking downstream dbt models using explicit Airbyte/Fivetran schema-drift alerts and deduped sync modes.
---
# Schema Drift Governance & Sync Modes

## Pipeline Reliability
- Set non-breaking schema change policies intentionally (`propagate_columns` with Slack/PagerDuty drift notifications, and `pause_connection` on breaking type changes or primary-key drops) so upstream app migrations never silently corrupt BI metrics.
- Use **Incremental | Append + Deduped** (backed by a reliable primary key + monotonic cursor) instead of `Full Refresh | Overwrite` on tables >100k rows to control warehouse compute and Monthly Active Rows (MAR) costs.
- Remember cursor-based incremental syncs using `updated_at` must use `>=` lookback windows (relying on primary-key deduplication) so multiple rows updated within the same millisecond are never skipped.
