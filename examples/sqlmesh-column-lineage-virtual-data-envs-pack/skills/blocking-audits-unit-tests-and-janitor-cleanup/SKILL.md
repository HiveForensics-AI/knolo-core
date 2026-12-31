---
name: blocking-audits-unit-tests-and-janitor-cleanup
description: Author fast SQLMesh YAML unit tests, blocking data audits, and scheduled sqlmesh janitor table cleanup.
---
# SQL Unit Tests, Blocking Audits & Automated Janitor Hygiene

## Operational Guidance
- Write deterministic SQLMesh unit tests in tests/*.yaml using DuckDB locally to verify edge cases (NULL joins, timezone rollups) in milliseconds inside CI without touching production warehouses.
- Attach blocking audits (not_null, unique_values, accepted_range) so bad upstream feeds halt virtual view promotion before corrupting dashboards, and run sqlmesh janitor regularly to expire obsolete physical snapshots.
