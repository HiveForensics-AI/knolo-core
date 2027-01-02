# Neo4j Cypher Indexing, Page Cache Sizing & Autonomous Cluster Routing Knowledge Pack

Production operations for Neo4j range/composite indexes, heap vs page cache memory budgets, and Bolt causal routing bookmarks.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `3c0d2977f4e6354116257632d9eaab09c1916cd0b437ccd9d2c3435b42cc25c1` |
| State   | `sha256-5b3e2ba57fc38d74e3c9f792b268b2d8ab755a68285080a10bd4ed52370742a3` |
| Bundle  | `sha256-d053be18513bd7df441a1ba783e3c5da3037e1f333b69e0329b1f4c24ec31a37` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `neo4j-cypher-index-planning` | Practical rules & verification checklist |
| `neo4j-heap-pagecache-sizing` | Practical rules & verification checklist |
| `neo4j-cluster-routing-bookmarks` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/neo4j-graph-database-pack/build.mjs
node examples/neo4j-graph-database-pack/verify.mjs
```
