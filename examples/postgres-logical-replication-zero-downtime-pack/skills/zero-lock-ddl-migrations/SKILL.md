---
name: zero-lock-ddl-migrations
description: Avoid ACCESS EXCLUSIVE lock queues during live PostgreSQL schema migrations.
---
# Lock-Timeout Guarded Migrations & Concurrent Index Builds

## Lock-Safe Schema Changes
- Prefix every migration with `SET lock_timeout = '2s'; SET statement_timeout = '30s';` so a blocked `ALTER TABLE` aborts cleanly instead of queuing all application queries behind an `ACCESS EXCLUSIVE` lock.
- Always create and drop production indexes with `CONCURRENTLY` and add `NOT NULL` constraints via a `CHECK (...) NOT VALID` followed by `VALIDATE CONSTRAINT`.
