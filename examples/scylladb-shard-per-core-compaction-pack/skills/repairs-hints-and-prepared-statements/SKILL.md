# Scheduled Repairs, Hinted Handoff & Prepared Statements

## Maintaining Cluster Entropy & CPU Efficiency
- Run Scylla Manager incremental/row-level repairs well within `gc_grace_seconds` (default 10 days) so deleted data never resurrects as zombies after a downed node recovers.
- Always reuse **Prepared Statements** for recurring CQL queries; un-prepared literal strings bypass statement caching, inflate coordinator CPU, and disable token-aware routing.
- Avoid `ALLOW FILTERING` and multi-partition `LOGGED BATCH` statements on OLTP paths; use unlogged single-partition batches only when all mutations share one partition key.\n