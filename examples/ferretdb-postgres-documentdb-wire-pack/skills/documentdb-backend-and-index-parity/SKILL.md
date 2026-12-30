---
name: documentdb-backend-and-index-parity
description: Validate FerretDB collection indexes and query pushdown behavior on PostgreSQL/DocumentDB before cutover.
---
# FerretDB Query Pushdown & PostgreSQL Backend Index Parity

## Operational Guidance
- Audit every production MongoDB filter, sort, and aggregation pipeline against FerretDB explain output so critical predicates push down to PostgreSQL indexes instead of scanning full collections in the proxy.
- Configure FerretDB with the DocumentDB PostgreSQL extension backend for native BSON indexing and higher aggregation compatibility on modern FerretDB v2 deployments.
