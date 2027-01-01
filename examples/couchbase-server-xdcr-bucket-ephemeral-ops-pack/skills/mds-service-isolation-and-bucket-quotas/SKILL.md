---
name: mds-service-isolation-and-bucket-quotas
description: Isolate Data, Index, Query, and Search services on right-sized nodes to avoid resource contention.
---
# Multi-Dimensional Scaling (MDS) & Bucket RAM Quotas

## Operational Guidance
- Run Data (KV), Index (GSI), and Query (N1QL) on dedicated node groups in production clusters so heavy ad-hoc N1QL queries never starve KV residency ratios.
- Monitor active item resident ratio (vb_active_resident_items_ratio) and tune Ephemeral vs Couchstore/Magma bucket eviction policies per workload SLA.
