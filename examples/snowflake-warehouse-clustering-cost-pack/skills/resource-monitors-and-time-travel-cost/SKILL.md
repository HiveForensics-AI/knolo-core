---
name: resource-monitors-and-time-travel-cost
description: Cap runaway Snowflake queries with statement timeouts, resource monitors, and transient staging tables.
---
# Resource Monitors, Statement Timeouts & Time Travel Storage Hygiene

## Cost Guardrails
- Configure account and warehouse `RESOURCE MONITORS` with notify thresholds at 75%/90% and suspend actions at 100%, paired with `STATEMENT_TIMEOUT_IN_SECONDS` on ad-hoc roles.
- Create ephemeral ETL staging tables as `TRANSIENT` with `DATA_RETENTION_TIME_IN_DAYS = 0` or `1` so high-churn merges do not accumulate 7-day Fail-safe storage charges.
