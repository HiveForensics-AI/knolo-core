---
name: flyway-liquibase-stale-locks-and-dry-runs
description: Validate Liquibase/Flyway SQL before touching production using update-sql/dryRun diffs and handle crashed DATABASECHANGELOGLOCK safely.
---
# Dry Runs & Lock Recovery

## Operational Discipline
- Review generated SQL via `liquibase update-sql` or Flyway `dryRunOutput` in PR checks and test migrations against a production-sized schema clone (anonymized) to catch full-table rewrites before release.
- Before manually clearing a stuck `DATABASECHANGELOGLOCK` (`liquibase release-locks`), confirm no active migration pod or DB session is still executing DDL (`pg_stat_activity`).
- Write forward-fix migrations instead of destructive `DROP` rollbacks whenever a schema change has already accepted live user writes.
