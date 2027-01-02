---
name: hudi-occ-multi-writer-and-metadata-table
description: Prevent timeline corruption when running concurrent Hudi writers and async table services using DynamoDB/ZooKeeper OCC lock providers.
---
# Multi-Writer Concurrency & Metadata Table

## Safety Invariants
- Whenever running multiple concurrent writers or decoupled async compaction/clustering against the same Hudi table, enable `hoodie.write.concurrency.mode=optimistic_concurrency_control` backed by a real distributed lock provider (DynamoDB, ZooKeeper, or Hive Metastore)—never `InProcessLockProvider` across JVMs.
- Keep the Hudi Metadata Table (`hoodie.metadata.enable=true`) enabled on S3/GCS tables to avoid slow cloud `LIST` calls during planning.
- Monitor `.hoodie/` timeline commit lag and failed rollback instants so stalled commits do not block subsequent compactions.
