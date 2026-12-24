---
name: backfill-reconciliation
description: Reconcile backfilled document versions and deletions at a migration barrier.
---

# Backfill reconciliation

A collection count does not prove migration completeness. A missing document
and a stale deleted document can cancel out numerically. Compare exact
document IDs and content-version identities in the authoritative live
snapshot with the candidate inventory. Reject duplicates, missing documents,
extra/deleted documents and content versions that do not match.

## Inventory barrier gate

Establish an ordered source-change barrier, including deletions, and track the
consumer watermark for both target and rollback indexes. Backfill from an
identified snapshot while capturing later mutations. Protect against a slow
backfill overwriting a newer event: store an authoritative document version
and only apply the newest event in the source ordering (including tombstones).
Do not acknowledge the source watermark until all events through it are
durable and query-visible.

Inventory, source snapshot and watermarks must describe the same barrier.
For a source partitioning scheme without one total order, use a vector of
per-partition watermarks and an equivalent consistent snapshot instead.
The example uses a single ordered stream for clarity, and assumes barriers
are truthful; export evidence from real storage systems before deployment.

Further reading: [Qdrant embedding model migration](https://qdrant.tech/documentation/tutorials-operations/embedding-model-migration/).
