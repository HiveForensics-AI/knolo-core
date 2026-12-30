---
name: ysql-batched-execution-and-indexes
description: Eliminate distributed RPC amplification in YSQL using covering indexes, hash vs range sharding, and BNL.
---
# YSQL Distributed RPC Reduction & Covering Index Design

## Operational Guidance
- Use EXPLAIN (ANALYZE, DIST) to inspect Storage Read Requests and Storage Rows Scanned, and add INCLUDE columns on secondary indexes to avoid double-hop main-table lookups.
- Enable yb_enable_batchednl=on and choose ASC/DESC range sharding on time-series or range-scanned primary keys instead of default HASH sharding when range predicates dominate.
