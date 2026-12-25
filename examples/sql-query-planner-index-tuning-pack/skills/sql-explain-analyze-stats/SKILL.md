---
name: sql-explain-analyze-stats
description: Reading actual vs estimated row counts, shared buffer hits/reads, and fixing correlated-column misestimates.
---

# SQL EXPLAIN (ANALYZE, BUFFERS), Extended Statistics & Plan Stability

## Execution Plan Diagnostics
- Always inspect `EXPLAIN (ANALYZE, BUFFERS)` rather than raw timing alone: compare estimated vs actual rows at every node to spot stale statistics or correlated multi-column predicates (fixed via CREATE STATISTICS ... (dependencies, ndistinct)).
- Watch for unexpected nested loops over large outer sets, external disk sorts (work_mem too small), and high shared read counts.
