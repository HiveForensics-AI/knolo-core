---
name: incremental-index-sync-triggers
description: Keep external-content SQLite FTS5 indexes synchronized with source tables using atomic triggers, backfill rebuilds, and strict integrity-check with rank=1.
---

# Incremental FTS5 Index Sync with Triggers

## When to apply
Using `content='docs', content_rowid='id'` external-content FTS5 tables to avoid storing document bodies twice on disk.

## Core rules
1. **Backfill existing rows immediately after attaching triggers.** Triggers only fire for future writes; rows inserted earlier are invisible to `MATCH` until you run `INSERT INTO docs_fts(docs_fts) VALUES('rebuild');`.
2. **Always issue the `'delete'` command with exact old values.** External-content FTS5 tables cannot look up stale tokens after a base row is updated or deleted; omitting old columns leaves ghost postings.
3. **Include `id` in the `UPDATE OF` guard (or keep `id` immutable).** Watching only `title, search_text` misses primary-key changes (`UPDATE docs SET id = 3 WHERE id = 2`), leaving a ghost posting at rowid `2`.
4. **Use `rank = 1` with `integrity-check` to catch content drift.** Plain `VALUES('integrity-check')` checks internal B-tree structure only and can silently pass even when base-table and FTS rows diverge. Passing `rank = 1` compares the inverted index against the external content table.

## Reference triggers and drift check
```sql
CREATE TRIGGER docs_ai AFTER INSERT ON docs BEGIN
  INSERT INTO docs_fts(rowid, title, search_text)
  VALUES (new.id, new.title, new.search_text);
END;

CREATE TRIGGER docs_ad AFTER DELETE ON docs BEGIN
  INSERT INTO docs_fts(docs_fts, rowid, title, search_text)
  VALUES ('delete', old.id, old.title, old.search_text);
END;

CREATE TRIGGER docs_au AFTER UPDATE OF id, title, search_text ON docs BEGIN
  INSERT INTO docs_fts(docs_fts, rowid, title, search_text)
  VALUES ('delete', old.id, old.title, old.search_text);
  INSERT INTO docs_fts(rowid, title, search_text)
  VALUES (new.id, new.title, new.search_text);
END;

-- Initial backfill when attaching to an existing table:
INSERT INTO docs_fts(docs_fts) VALUES('rebuild');

-- Strict drift check (catches stale postings / missing rows):
INSERT INTO docs_fts(docs_fts, rank) VALUES('integrity-check', 1);
```

## Verification checks
- Pre-existing rows become searchable after the initial `rebuild`.
- Updating `title`, `search_text`, or `id` leaves zero ghost postings when checked with `VALUES('integrity-check', 1)`.
- Deliberately skipping a trigger delete reproduces a drift error under `VALUES('integrity-check', 1)` even where plain `VALUES('integrity-check')` may pass.
