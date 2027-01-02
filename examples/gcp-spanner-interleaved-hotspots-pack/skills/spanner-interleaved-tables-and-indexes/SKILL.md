---
name: spanner-interleaved-tables-and-indexes
description: Cut distributed join latency in Cloud Spanner with INTERLEAVE IN PARENT tables, covering STORING indexes, and staying under 40k mutation limits.
---
# Table Interleaving & Covering Indexes

## Physical Layout Tuning
- Co-locate tightly coupled 1:N hierarchies (`Orders` -> `OrderItems`) using `INTERLEAVE IN PARENT Orders ON DELETE CASCADE` so joins execute locally inside a single split without cross-node RPCs, while keeping each parent row tree under ~4 GB.
- Add `STORING (col1, col2)` clauses to hot secondary indexes to eliminate expensive index-to-base-table back-joins.
- Keep each read-write transaction well below Spanner's mutation limit (80,000 mutations including index entries) by chunking large backfills with Partitioned DML (`RUN PARTITIONED DML`).
