# Invalid index runbook

`CREATE INDEX CONCURRENTLY` cannot run inside a transaction block and leaves
an `INVALID` index behind when it fails.

After every concurrent build, run
`SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;`.
An invalid index is ignored by the planner but still slows every write.

Recover with `DROP INDEX CONCURRENTLY` and a fresh build, or with
`REINDEX INDEX CONCURRENTLY` on PostgreSQL 12 and later. Promote a finished
unique index with `ADD CONSTRAINT ... UNIQUE USING INDEX` or
`ADD CONSTRAINT ... PRIMARY KEY USING INDEX`.
