---
name: strict-schema-and-parquet-copy-loading
description: Define typed Kuzu node/rel tables and load large graphs via columnar Parquet COPY FROM pipelines.
---
# Strict Property-Graph Schemas & Parallel Parquet Bulk Loading

## Operational Guidance
- Define explicit NODE TABLE and REL TABLE schemas with tight integer/UUID primary keys and MANY_ONE/ONE_ONE cardinality hints so Kuzu chooses compact CSR adjacency layouts.
- Load millions of nodes and edges via COPY <Table> FROM 'data/*.parquet' instead of row-by-row CREATE statements to exploit parallel vectorized ingestion and avoid WAL bloat.
