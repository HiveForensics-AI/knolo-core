---
name: surrealdb-indexes-and-graph-edges
description: Keep SurrealDB queries fast as tables grow by indexing filter fields, defining UNIQUE constraints, and verifying EXPLAIN plans.
---
# Indexing & Graph Traversal Performance

## Query Optimization
- Inspect hot SurrealQL queries with `EXPLAIN FULL` to verify index scans (`Iterate Index`) instead of full `Iterate Table` scans.
- Add `DEFINE INDEX unique_email ON user FIELDS email UNIQUE` and index `in` / `out` fields (or composite `(in, out)`) on `RELATE` edge tables (`DEFINE TABLE purchased TYPE RELATION IN user OUT product ENFORCED`) for fast graph hops.
- Bound recursive graph traversals and list queries with explicit `LIMIT` and `START` (or cursor predicates on record IDs) so unbounded subgraphs never exhaust memory.
