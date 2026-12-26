---
name: drizzle-migrations-journal-and-push-rules
description: Keep Drizzle ORM production schemas auditable by committing generated SQL + meta/_journal.json and running migrate() instead of drizzle-kit push.
---
# Drizzle Migration Journals & Production Discipline

## Schema Governance
- Use `drizzle-kit generate` and commit both the generated `.sql` files and `meta/_journal.json` to Git for all shared environments—reserve `drizzle-kit push` strictly for throwaway local dev databases in `drizzle`.
- Run `migrate(db, { migrationsFolder })` from a single dedicated deploy job (never from every serverless cold start), and review generated SQL for lock-safe `CREATE INDEX CONCURRENTLY` or backfills.
- Keep `casing: 'snake_case'` and explicit constraint/index names consistent across `schema.ts` so generated diffs stay readable and deterministic.
