---
name: star-tree-and-inverted-indexes
description: Cut sub-second OLAP p99 latency in Apache Pinot using Star-Tree pre-aggregation and sorted forward indexes.
---
# Pinot Star-Tree Indexes, Inverted vs Sorted Indexes & Dictionary Trade-Offs

## Low-Latency Indexing
- Add a Star-Tree index in `pinot` for high-QPS dashboard aggregations with predictable dimension combinations, keeping `maxLeafRecords` tuned (e.g. 10,000) to avoid storage blowup.
- Disable dictionary encoding (`noDictionaryColumns`) on high-cardinality UUIDs, raw JSON strings, and float metrics so segment heap footprint stays bounded, and use sorted index on the single highest-selectivity tenant column.
