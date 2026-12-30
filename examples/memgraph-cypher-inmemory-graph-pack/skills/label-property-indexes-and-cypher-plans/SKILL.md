---
name: label-property-indexes-and-cypher-plans
description: Eliminate full graph scans in Memgraph with label-property indexes, edge-type indexes, and EXPLAIN/PROFILE.
---
# Memgraph Index Selection & Cypher Query Plan Auditing

## Operational Guidance
- Create label-property indexes (CREATE INDEX ON :Account(id)) and unique constraints before bulk ingestion so MERGE statements perform O(1) index lookups instead of O(N) label scans.
- Inspect slow traversals with EXPLAIN and PROFILE, bounding variable-length path hops (for example [:TRANSFER*1..4]) and filtering start nodes first to prevent combinatorial memory blowups.
