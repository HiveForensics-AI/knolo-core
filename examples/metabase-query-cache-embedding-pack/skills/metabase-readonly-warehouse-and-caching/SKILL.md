---
name: metabase-readonly-warehouse-and-caching
description: Protect transactional databases from Metabase BI spikes using read replicas, read-only DB roles, statement timeouts, and per-question caching.
---
# Warehouse Isolation & Query Caching

## Performance & Cost Safety
- Never connect Metabase to a live OLTP write primary; point it at a dedicated read replica or analytical warehouse using a strictly **read-only** database user with an enforced `statement_timeout` (e.g. `30s–60s`).
- Enable Metabase Query Caching with deliberate per-database/per-dashboard TTLs (e.g. 15m–4h) and disable aggressive periodic fingerprint/sync scans (`Refingerprint` off for huge append-only tables) to avoid surprise warehouse compute bills.
- Set `MB_DB_CONNECTION_URI` pool caps and JVM `-Xmx` conservatively (`<= 75%` of container RAM) to prevent container OOMKills during large CSV/XLSX exports.
