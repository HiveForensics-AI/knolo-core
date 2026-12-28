---
name: shard-key-colocation-and-sort-keys
description: Avoid cross-partition repartition joins and maximize segment elimination in SingleStore Universal Storage tables.
---
# SingleStore Shard Key Co-Location & Columnstore Sort Keys

## Distributed Storage Design
- Choose high-cardinality `SHARD KEY` columns shared across frequently joined tables (e.g. `tenant_id` or `account_id`) in `singlestore` so joins execute locally on leaf partitions without network reshuffling.
- Define `SORT KEY` along dominant range-filter columns (such as `(tenant_id, created_at)`) and add secondary hash indexes only for selective point lookups on Universal Storage columnstore tables.
