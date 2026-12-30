---
name: frostdb-memory-and-s3-compaction
description: Size Parca server FrostDB active-memory limits and object-storage persistence for multi-week profiling history.
---
# FrostDB Memory Guardrails & Object-Storage Persistence

## Operational Guidance
- Set --storage-active-memory below 60% of Parca server container RAM and enable S3/GCS bucket persistence (--storage-enable-wal plus bucket config) so older Arrow/Parquet granules flush off-heap cleanly.
- Use Parca Compare mode across two git-tag time windows during performance reviews to prove CPU and memory allocation reductions quantitatively before closing optimization tickets.
