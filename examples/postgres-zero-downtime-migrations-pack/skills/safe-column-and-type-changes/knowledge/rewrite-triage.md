# Rewrite triage

Adding a column with a constant or stable default is metadata-only since
PostgreSQL 11. A volatile default such as `random()`, `gen_random_uuid()`,
or `clock_timestamp()` rewrites the whole table under `ACCESS EXCLUSIVE`.

To add `NOT NULL` without a long scan under `ACCESS EXCLUSIVE`, add
`CHECK (col IS NOT NULL) NOT VALID`, run `VALIDATE CONSTRAINT`, then
`SET NOT NULL`, which skips the scan on PostgreSQL 12 and later.

`varchar(n)` to `text` is binary-coercible. `int` to `bigint` rewrites the
table and rebuilds every index; use an expand and contract column swap.
Compare `pg_relation_filenode()` before and after on a staging copy to prove
whether a change rewrote the table.
