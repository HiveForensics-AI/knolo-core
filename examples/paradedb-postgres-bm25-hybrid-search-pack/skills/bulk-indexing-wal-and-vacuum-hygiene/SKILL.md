---
name: bulk-indexing-wal-and-vacuum-hygiene
description: Tune PostgreSQL maintenance_work_mem, autovacuum, and segment merges for ParadeDB write-heavy tables.
---
# Bulk Load Indexing, WAL Sizing & Autovacuum Maintenance

## Operational Guidance
- Load large initial datasets before running CREATE INDEX USING bm25 with elevated maintenance_work_mem so Tantivy builds compact segments in one pass instead of generating heavy WAL churn per row.
- Keep PostgreSQL autovacuum aggressive on tables with frequent UPDATE/DELETE churn so dead tuples are purged promptly from both the heap and ParadeDB BM25 index segments.
