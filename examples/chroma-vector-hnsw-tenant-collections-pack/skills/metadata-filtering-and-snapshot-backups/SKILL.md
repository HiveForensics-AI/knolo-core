---
name: metadata-filtering-and-snapshot-backups
description: Keep Chroma metadata fields flat and typed for fast where filtering, and back up SQLite + HNSW cleanly.
---
# Typed Metadata Filtering & Consistent Persistence Backups

## Operational Guidance
- Store scalar typed metadata (status, published_epoch int, category str) for Chroma where pre-filtering rather than packing nested JSON blobs into strings, avoiding expensive post-filtering.
- Back up Chroma persistent storage using filesystem/volume snapshots (or offline quiesced copies capturing both chroma.sqlite3 and HNSW index directories atomically) and verify restore query recall in staging.
