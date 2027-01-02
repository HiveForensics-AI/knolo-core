---
name: prisma-migrate-deploy-and-drift
description: Avoid accidental production data loss in Prisma by using migrate deploy exclusively in production and reviewing generated SQL before merge.
---
# Safe Prisma Migrations

## Schema Evolution
- Never run `prisma migrate dev` or `prisma db push` against staging/production (both can drop columns/tables or reset state); use `prisma migrate deploy` strictly from a single pre-deploy CI job.
- Inspect every generated `migration.sql` file in PR review—Prisma's auto-generated DDL can emit locking `ALTER TABLE` or drop-and-recreate statements on enum/type changes; customize with `--create-only` when expand-and-contract or `CONCURRENTLY` is needed.
- Never leave interactive `$transaction` callbacks open across external HTTP calls, which pins DB connections and hits the default 5s transaction timeout.
