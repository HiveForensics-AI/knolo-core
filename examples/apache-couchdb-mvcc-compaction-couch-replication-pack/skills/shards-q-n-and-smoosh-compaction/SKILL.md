---
name: shards-q-n-and-smoosh-compaction
description: Right-size CouchDB database shards and prevent append-only B-tree disk bloat.
---
# Shard Sizing (q/n) & Smoosh Automatic Compaction

## Operational Guidance
- Choose q (shard count) based on expected database size (targeting ~10-50GB per shard) and n=3 across 3+ cluster nodes rather than leaving oversized defaults on tiny DBs.
- Monitor smoosh compaction channels and ensure sufficient free disk space (at least 2x the largest active shard) so view and database compactions never stall.
