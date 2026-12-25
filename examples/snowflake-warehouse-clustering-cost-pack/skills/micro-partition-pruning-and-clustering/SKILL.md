---
name: micro-partition-pruning-and-clustering
description: Maximize Snowflake micro-partition pruning and control automatic reclustering credit spend.
---
# Micro-Partition Pruning, Clustering Keys & Search Optimization

## Pruning Efficiency
- Inspect Query Profile `Partitions scanned` vs `Partitions total`; rewrite predicates to avoid wrapping clustered columns in non-sargable functions (`DATE_TRUNC('day', ts)` -> `ts >= ... AND ts < ...`).
- Sort bulk ingestion files along the dominant filter key (typically event timestamp + tenant_id) before `COPY INTO` so natural clustering avoids automatic reclustering fees.
- Check `SYSTEM$CLUSTERING_INFORMATION` before adding a `CLUSTER BY` key; reserve automatic clustering for multi-terabyte tables with high overlap depth and frequent range scans.
