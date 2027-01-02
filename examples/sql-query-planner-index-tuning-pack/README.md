# SQL Query Planner Indexes, Cardinality Estimates & N+1 Prevention Knowledge Pack

Apache-2.0 relational performance pack for composite B-tree index ordering, sargable predicates, keyset pagination, and execution-plan regression checks.

## Included Skills
- `sql-composite-index-sargability` - SQL Composite B-Tree Ordering (Equality-Sort-Range) & Sargable Predicates
- `sql-keyset-pagination-nplus1` - SQL KeysetPagination, Batch Loading & Avoiding OFFSET Scans
- `sql-explain-analyze-stats` - SQL EXPLAIN (ANALYZE, BUFFERS), Extended Statistics & Plan Stability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bc9cbe272ada375657322e73632b923652f98c56423797ae3af74f2aef98df6c`)
- Verified `stateRoot`: `sha256-5dc72e86d07c430863dee6fa774b0ec71fe48f1dc7d6d50726ae33226c4c66a7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sql-query-planner-index-tuning-pack/build.mjs
node examples/sql-query-planner-index-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
