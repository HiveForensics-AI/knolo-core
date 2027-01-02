---
name: superset-rls-rbac-and-sql-lab-limits
description: Isolate multi-tenant BI data in Apache Superset using Row-Level Security filters, read-only warehouse credentials, and strict SQL Lab timeouts.
---
# Multi-Tenant RLS & Warehouse Protection

## Security & Cost Controls
- Connect every analytical database to Superset using a strictly **read-only** warehouse role with query-level CPU/byte limits (never DDL/DML credentials) and disable `Allow DML` in database extra settings.
- Apply Row-Level Security (RLS) rules (`Base` filters for mandatory tenant scoping, `Regular` filters for additive department access) using Jinja `{{ current_username() }}` / custom macros, and verify RLS with non-admin test roles.
- Cap `SQL_MAX_ROW` (e.g. `10000`), `SQLLAB_ASYNC_TIME_LIMIT_SEC`, and `DISPLAY_MAX_ROW` so ad-hoc SQL Lab exports cannot OOM workers or blow BigQuery/Snowflake budgets.
