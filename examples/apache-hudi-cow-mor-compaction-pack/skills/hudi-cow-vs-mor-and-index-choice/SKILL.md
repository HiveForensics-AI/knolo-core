---
name: hudi-cow-vs-mor-and-index-choice
description: Match Apache Hudi storage types and index engines to update frequency so write latency and read amplification stay balanced.
---
# Apache Hudi CoW vs MoR & Indexing Strategy

## Table Design Rules
- Choose **Copy-on-Write (CoW)** in `hudi` for append-heavy or infrequent batch updates where fast Parquet scan latency matters most, and choose **Merge-on-Read (MoR)** for high-frequency streaming upserts/CDC (writing fast Avro delta logs and merging asynchronously).
- Pick the right index type: `BUCKET` index for huge uniform update tables (eliminating Bloom false-positive lookups), `RECORD_INDEX` (metadata table) for global primary-key upserts, or `SIMPLE`/`BLOOM` for partition-scoped recent updates.
- Tune `hoodie.parquet.small.file.limit` (e.g. `100 MB`) and `hoodie.parquet.max.file.size` (`128–256 MB`) to avoid small-file explosions.
