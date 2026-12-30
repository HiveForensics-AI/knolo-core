---
name: append-only-storage-and-tx-batching
description: Tune immudb commit-log fsync policies, index cleanup thresholds, and batch transactions for audit streams.
---
# Append-Only Commit-Log Tuning & High-Throughput Audit Batching

## Operational Guidance
- Batch high-volume audit events into VerifiedSetAll or batched SQL transactions (100-500 entries per tx) so immudb amortizes Merkle tree root updates and disk fsyncs without sacrificing per-record proofs.
- Schedule controlled index compaction/flush windows and monitor immudb_number_of_stored_entries and disk utilization separately for data, commit-log, and index directories.
