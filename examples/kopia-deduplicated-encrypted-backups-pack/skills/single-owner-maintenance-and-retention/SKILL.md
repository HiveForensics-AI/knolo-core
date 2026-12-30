---
name: single-owner-maintenance-and-retention
description: Designate a single Kopia maintenance owner and configure explicit GFS retention policies per workload.
---
# Single-Owner Repository Maintenance & GFS Retention Policies

## Operational Guidance
- Assign exactly one dedicated, high-memory host as the `kopia maintenance set --owner` for shared multi-host repositories so concurrent `quick`/`full` compaction jobs do not contend on blob-index rewriting.
- Define explicit `keep-latest`, `keep-hourly`, `keep-daily`, `keep-weekly`, and `keep-monthly` retention tiers per source path, and ignore transient caches (`.cache`, `node_modules`, PostgreSQL un-quiesced `pg_data` without `pg_basebackup`) via `.kopiaignore`.
