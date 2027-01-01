---
name: hidden-partitioning-and-catalog-locking
description: Prevent partition skew and lost commits under concurrent writers.
---
# Hidden Partitioning & Atomic Catalog Commit Locking

## Operational Guidance
- Use Iceberg hidden partition transforms (days(ts), bucket(64, tenant_id)) and evolve partition specs in place without rewriting historical files.
- Back production tables with an atomic catalog (REST/Nessie/Polaris/Glue/JDBC with optimistic locking) rather than raw Hadoop filesystem catalogs.
