---
name: foreign-keys-and-migration-safety
description: Enforce per-connection foreign keys and perform zero-corruption SQLite schema migrations without breaking constraints.
---

# Per-Connection Foreign Keys and Safe Schema Migrations

## Connection-scoped enforcement trap

SQLite disables foreign key enforcement by default for backwards compatibility. Declaring `REFERENCES parent(id) ON DELETE CASCADE` in `CREATE TABLE` is silently ignored unless **each connection** executes:

```sql
PRAGMA foreign_keys = ON;
```

Executing `PRAGMA foreign_keys = ON` once during schema migration does not persist to future connections. Every database factory or pool `onConnect` hook must run it before issuing queries.

## Safe 12-step table-rebuild migration order

When changing column types, check constraints, or dropping referenced columns via table rebuild (`CREATE TABLE new_t ...`, copy rows, `DROP TABLE old_t`, `ALTER TABLE new_t RENAME TO old_t`):

1. Outside the transaction, disable foreign keys on the migration connection (`PRAGMA foreign_keys = OFF`). Changing `PRAGMA foreign_keys` inside an active transaction is a silent no-op in SQLite.
2. Start an exclusive or immediate transaction (`BEGIN IMMEDIATE`) so no concurrent writer mutates rows mid-rebuild.
3. Create the replacement table, copy data deterministically, drop the old table, rename the new table, and recreate all indexes, triggers, and views that belonged to the old table.
4. Run `PRAGMA foreign_key_check` **before** `COMMIT`. If any row is returned, execute `ROLLBACK` immediately and fail closed.
5. `COMMIT`, then immediately re-enable `PRAGMA foreign_keys = ON`.

## Avoiding long migration stalls

Do not combine `VACUUM` with routine schema migrations on multi-gigabyte databases during online traffic; `VACUUM` rewrites the entire file under an exclusive lock and blocks all writers for the full copy duration.
