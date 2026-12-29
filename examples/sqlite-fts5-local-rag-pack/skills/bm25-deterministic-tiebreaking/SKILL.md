---
name: bm25-deterministic-tiebreaking
description: Produce reproducible SQLite FTS5 BM25 rankings and stable pagination using explicit weights, deterministic tie-breakers, and fixed read snapshots.
---

# Deterministic BM25 Ranking and Pagination

## When to apply
Any agent retrieval tool, evaluation harness, or paginated UI that depends on repeatable ordering across runs and incremental updates.

## Core rules
1. **Remember `bm25()` returns negative scores in SQLite.** Lower (more negative) values are better matches, so sort `ASC`, never `DESC`.
2. **Pass explicit per-column weights.** Specify weights in the exact order of indexed columns (e.g., title higher than body): `bm25(docs_fts, 10.0, 1.0)`.
3. **Always append a unique stable tie-breaker.** Identical BM25 scores occur frequently on short notes or boilerplate chunks. Add `d.doc_key ASC` so result order never depends on B-tree layout or rebuild order.
4. **Pin a read snapshot for keyset pagination.** Even with `(last_score, last_doc_key)` cursors, concurrent corpus writes shift IDF and change BM25 scores between pages. Execute multi-page reads inside one short read transaction or against a pinned DB snapshot.
5. **Pin the corpus digest before evaluating recall.** Report score changes only against the exact same DB snapshot and tokenizer configuration.

## Reference query
```sql
SELECT
  d.doc_key,
  d.title,
  bm25(docs_fts, 10.0, 1.0) AS score
FROM docs_fts
JOIN docs d ON d.id = docs_fts.rowid
WHERE docs_fts MATCH ?
ORDER BY score ASC, d.doc_key ASC
LIMIT ?;
```

## Verification checks
- Rebuilding the DB with rows inserted in reversed order produces the exact same ordered list of `doc_key` values.
- Ties on identical chunk text break identically on Windows, macOS, and Linux.
