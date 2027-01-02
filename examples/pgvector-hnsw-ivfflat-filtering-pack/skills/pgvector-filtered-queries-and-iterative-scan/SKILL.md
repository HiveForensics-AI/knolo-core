---
name: pgvector-filtered-queries-and-iterative-scan
description: Prevent pgvector filtered WHERE queries from returning fewer than K rows by enabling hnsw.iterative_scan, matching distance operators, and partitioning by tenant.
---
# Filtered Vector Search & Recall Safety

## Query Pitfalls
- Ensure the `ORDER BY` distance operator matches the index operator class **exactly** (`<=>` for `vector_cosine_ops`, `<->` for `vector_l2_ops`, `<#>` for `vector_ip_ops`), and always include `LIMIT K` so PostgreSQL uses the vector index.
- Enable pgvector 0.8+ `SET LOCAL hnsw.iterative_scan = relaxed_order;` (or `strict_order`) with `hnsw.ef_search = 100` whenever pairing `WHERE` filters with vector search—without iterative scans, selective filters exhaust `ef_search` candidates and return 0 or truncated results.
- For large multi-tenant tables, combine list/hash PostgreSQL table partitioning on `tenant_id` (or partial HNSW indexes for giant tenants) so queries scan only one tenant's HNSW graph.
