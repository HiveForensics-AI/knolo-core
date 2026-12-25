---
name: postgres-online-migrations-locks
description: Avoiding AccessExclusiveLock queues with lock_timeout, CREATE INDEX CONCURRENTLY, and NOT VALID constraints.
---

# PostgreSQL Zero-Downtime Migrations, Lock Timeouts & Concurrent Indexes

## Lock-Safe DDL Playbook
- Always set SET lock_timeout = '2s' and SET statement_timeout in migration scripts so an ALTER TABLE waiting on a long query fails fast instead of queueing every subsequent SELECT behind an AccessExclusiveLock.
- Build indexes with CREATE INDEX CONCURRENTLY and add foreign keys/check constraints in two phases: ADD CONSTRAINT ... NOT VALID followed by VALIDATE CONSTRAINT (which takes ShareUpdateExclusiveLock).
