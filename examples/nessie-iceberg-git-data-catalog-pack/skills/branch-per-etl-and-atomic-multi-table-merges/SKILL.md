---
name: branch-per-etl-and-atomic-multi-table-merges
description: Run Spark/Flink/Trino ETL on isolated Nessie branches and merge multi-table updates atomically into main.
---
# Branch-Per-ETL Isolation & Atomic Multi-Table Iceberg Merges

## Operational Guidance
- Point nightly or batch Spark/Trino pipelines at a short-lived Nessie branch created from main, run data-quality assertions across all updated tables on that branch, and merge atomically into main so BI dashboards never observe half-updated fact and dimension tables.
- Tag release milestones (CREATE TAG release_2026_12) in Nessie so ML training runs and regulatory audits can query exact multi-table historical state reproducibly.
