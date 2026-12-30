---
name: nessie-gc-and-unreferenced-file-expiry
description: Run Nessie GC (mark-and-sweep) instead of naive per-table Iceberg expire_snapshots to protect branch history.
---
# Branch-Aware Nessie GC & Safe Object-Storage Expiry

## Operational Guidance
- Never run plain single-table Iceberg expire_snapshots aggressively across Nessie-managed warehouses without respecting live branches and tags; instead use nessie-gc mark-and-sweep with explicit cutoff policies.
- Prune obsolete ephemeral ETL branches promptly after merge so Nessie GC can reclaim unreferenced Parquet data files and old Iceberg manifests from S3.
