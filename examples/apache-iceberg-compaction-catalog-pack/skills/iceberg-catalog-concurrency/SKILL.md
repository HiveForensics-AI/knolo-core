---
name: iceberg-catalog-concurrency
description: Optimistic concurrency control with REST/Glue/Nessie catalogs and Merge-on-Read vs Copy-on-Write tradeoffs.
---

# Apache Iceberg Atomic Catalog Commits & Row-Level Deletes

## Atomic Commits & Concurrency
- Always use an atomic compare-and-swap catalog (Iceberg REST Catalog, Polaris, Nessie, JDBC, or AWS Glue with optimistic locking); never use raw Hadoop/S3 filesystem catalogs for concurrent writers.
- Choose Copy-on-Write (CoW) for batch tables dominated by read throughput, and Merge-on-Read (MoR) with positional delete files for high-frequency CDC upserts paired with regular compaction.
- Configure commit.retry.num-retries and isolation-level=serializable when concurrent MERGE INTO jobs touch overlapping partitions.
