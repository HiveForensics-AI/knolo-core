# Neo4j Cypher Query Planning & Index Hygiene

## Operational Rules
- Always parameterize Cypher literals (`$userId`, `$since`) so the query plan cache reuses compiled plans instead of recompiling and triggering GC pauses on every request.
- Inspect hot queries with `PROFILE` (not just `EXPLAIN`) and eliminate unexpected `NodeByLabelScan` or `CartesianProduct` operators by creating targeted range or composite indexes.
- Bound variable-length path traversals (for example `[*1..4]`) and filter node labels early so expansion never explodes across supernodes.
- Use `CALL { ... } IN TRANSACTIONS OF 1000 ROWS` for large graph backfills to prevent single-transaction heap exhaustion.

## Verification Checklist
- Confirm `SHOW INDEXES` shows `ONLINE` status and `populationPercent = 100` on all required indexes.
- Verify `PROFILE` reports low total `db hits` and `NodeIndexSeek` entry points on critical queries.\n