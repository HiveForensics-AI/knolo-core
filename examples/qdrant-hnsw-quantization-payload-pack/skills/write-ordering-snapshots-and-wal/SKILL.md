# Write Ordering, Snapshots & Segment Optimization

## Production Operations Hygiene
- During bulk initial backfill, temporarily raise `indexing_threshold: 0` (or large value) to skip rebuilding HNSW repeatedly, then restore `indexing_threshold: 20000` once upload completes so segments index in one clean pass.
- Use `wait=true` only for interactive point mutations that require immediate read visibility; keep batch ingestion asynchronous and checkpoint by WAL/offset.
- Automate collection snapshots to object storage and verify snapshot checksums + restore drills on a staging node before upgrading major Qdrant versions.\n