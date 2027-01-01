---
name: rocksdb-memory-and-shard-key-design
description: Prevent OOM kills and hotspot DB-Servers through RocksDB caps and balanced shard keys.
---
# RocksDB Block Cache Sizing & Shard Key Distribution

## Operational Guidance
- Set --rocksdb.total-write-buffer-size and --rocksdb.block-cache-size explicitly inside containers so RocksDB memory stays well below cgroup limits.
- Choose high-cardinality shardKeys and distributeShardsLike on co-queried collections so multi-collection AQL joins and graph traversals minimize inter-shard network hops.
