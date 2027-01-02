---
name: solr-cloud-zookeeper-and-shard-sizing
description: Stabilize SolrCloud collections with dedicated ZooKeeper ensembles, 20-50 GB shard sizing, and TLOG+PULL replicas for read-heavy clusters.
---
# ZooKeeper Quorum & Replica Topology

## Cluster Architecture
- Run an odd-numbered (3 or 5 node) dedicated ZooKeeper ensemble on separate disks from Solr data directories so heavy merge I/O never causes session timeouts.
- Size shards to 20-50 GB (or ~20M–50M typical docs) and prefer `TLOG` + `PULL` replicas over all-`NRT` replicas on read-heavy catalogs to eliminate duplicate indexing CPU across followers.
- Keep `maxWarmingSearchers` at `2` and size JVM heap below 31 GB (compressed OOPs) while leaving >=50% host RAM for Lucene mmap page cache.
