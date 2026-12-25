---
name: django-zero-downtime-schema-migrations
description: Prevent table-lock outages during Django deployments using SeparateDatabaseAndState, AddIndexConcurrently, and explicit lock_timeout.
---
# Django Zero-Downtime Schema Migrations

## Migration Safety Rules
- Set `atomic = False` and use `AddIndexConcurrently` / `RemoveIndexConcurrently` (PostgreSQL) on large `django` tables so index builds never take an `ACCESS EXCLUSIVE` lock that blocks live reads and writes.
- Follow expand-and-contract for column drops or renames: remove ORM references using `SeparateDatabaseAndState` in release 1, then drop the physical column in release 2.
- Enforce a short PostgreSQL `lock_timeout` (e.g. `2s`) inside migration runners so a blocked DDL statement fails fast instead of queueing every subsequent query behind it.
