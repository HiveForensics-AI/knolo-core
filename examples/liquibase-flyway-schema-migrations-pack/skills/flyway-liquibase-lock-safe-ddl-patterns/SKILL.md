---
name: flyway-liquibase-lock-safe-ddl-patterns
description: Prevent production outages during Flyway/Liquibase migrations by setting lock_timeout, using CONCURRENTLY indexes, and separating expand/contract releases.
---
# Zero-Downtime DDL Execution

## Locking & Compatibility
- Set `SET lock_timeout = '3s'; SET statement_timeout = '30s';` at the top of risky DDL migrations so a blocked `ALTER TABLE` fails fast instead of queueing every live application query behind an `ACCESS EXCLUSIVE` lock.
- Run PostgreSQL `CREATE INDEX CONCURRENTLY` outside transactions (`runInTransaction="false"` in Liquibase or `.sql.conf` `executeInTransaction=false` in Flyway).
- Pair every breaking rename/drop with backward-compatible expand-and-contract steps so the previous application version remains 100% functional during rolling deploys and instant rollbacks.
