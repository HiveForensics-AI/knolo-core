---
name: iceberg-hidden-partition-evolution
description: Iceberg field-ID schema evolution, hidden partition transforms, and avoiding write-amplifying partition specs.
---

# Apache Iceberg Hidden Partitioning & Safe Schema Evolution

## Field IDs & Partition Transforms
- Iceberg tracks columns by immutable integer field IDs, making column renames, drops, and reordering metadata-only operations without rewriting historical Parquet files.
- Use hidden partition transforms (days(event_ts), bucket(64, tenant_id), truncate(16, region)) instead of manual derived partition columns so SQL predicates on event_ts automatically prune manifests.
- Evolve partition specs in place via ALTER TABLE ADD PARTITION FIELD; Iceberg binds each manifest to the partition spec active when written.
