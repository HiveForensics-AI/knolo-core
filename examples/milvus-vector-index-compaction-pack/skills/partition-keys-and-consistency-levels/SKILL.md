# Multi-Tenant Partition Keys & Consistency Levels

## High-Selectivity Filtered Search
- For multi-tenant SaaS collections, declare a `partition_key` field (`tenant_id`) instead of creating tens of thousands of manual collections or partitions, avoiding etcd metadata bloat.
- Create scalar inverted indexes on high-cardinality filter columns (`status`, `category`) so Milvus evaluates bitset filters before graph traversal.
- Default to `Bounded` consistency for read-heavy search (avoids waiting on global rootcoord time-tick sync on every query) and reserve `Strong` consistency only for read-your-own-writes critical workflows.\n