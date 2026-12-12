---
name: corruption-triage-and-integrity-check
description: Triage suspected SQLite database corruption safely using read-only snapshots, integrity_check, and sqlite3 .recover.
---

# Corruption Triage and Read-Only Recovery Procedure

## First rule: preserve forensic evidence before touching the file

Before running any repair or opening a suspect database in read-write mode, freeze writes and copy the **entire file trio** (`app.db`, `app.db-wal`, and `app.db-shm`, if present) to an isolated staging directory. Never run recovery commands directly against the sole production copy.

## Diagnostic checks in order of cost

1. `PRAGMA quick_check`: Verifies B-tree structure and table page consistency without cross-checking secondary indexes against table rows. Fast first signal on large databases.
2. `PRAGMA integrity_check(100)`: Performs full B-tree, `NOT NULL`, `UNIQUE`, and index-to-table cross-checks (capped at 100 reported errors). A healthy database returns a single row containing `ok`.
3. `PRAGMA foreign_key_check`: Checks referential integrity independently; `integrity_check` does **not** validate foreign key references.

## Safe read-only inspection (`?immutable=1` hazard)

Opening a database with URI parameter `file:/path/app.db?mode=ro&immutable=1` tells SQLite to skip all locking and ignore `-wal` files completely. Only use `immutable=1` on a frozen forensic copy where no `-wal` file exists (or after checkpointing); using `immutable=1` on a live database with concurrent writers causes torn reads and false `SQLITE_CORRUPT` errors.

## Recovery workflow

1. If only a secondary index is corrupt (`integrity_check` reports missing or extra index entries while table rows are intact), run `REINDEX` on the staged copy and re-run `PRAGMA integrity_check`.
2. If table B-tree pages are damaged, extract surviving rows into a brand-new database file with the official CLI:
   `sqlite3 damaged.db ".recover" | sqlite3 recovered.db`
3. Run `PRAGMA integrity_check` and `PRAGMA foreign_key_check` on `recovered.db`, compare row counts and business invariants against recent backups, and swap only after verification passes.
