---
name: hudi-async-compaction-clustering-and-clean
description: Keep Apache Hudi MoR read speeds fast and S3 bills bounded by scheduling async compaction, clustering, and timeline cleaning separately from writers.
---
# Async Table Services: Compaction, Clustering & Clean

## Lifecycle Hygiene
- Schedule MoR compaction asynchronously (`hoodie.compact.inline=false`, `hoodie.compact.schedule.inline=true` with a dedicated compaction job) so heavy Parquet rewrites never stall streaming ingestion checkpoints.
- Enable Hudi Cleaner (`KEEP_LATEST_COMMITS` or `KEEP_LATEST_BY_HOURS`) with retention longer than your longest running BI query so readers never hit `FileNotFoundException` while old file slices still reclaim S3 space.
- Use async **Clustering** (`ZORDER` / `HILBERT` on frequent filter columns) on append-heavy CoW/MoR tables to maximize data skipping.
