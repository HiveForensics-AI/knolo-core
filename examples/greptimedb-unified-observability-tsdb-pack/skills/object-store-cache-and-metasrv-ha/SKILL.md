---
name: object-store-cache-and-metasrv-ha
description: Separate GreptimeDB Metasrv etcd quorum from stateless Frontends and size Datanode local read caches over S3.
---
# Distributed Metasrv HA & Object-Store Read Caching

## Operational Guidance
- Run distributed GreptimeDB with a 3-node etcd-backed Metasrv cluster, stateless Frontends behind a load balancer, and Datanodes backed by S3/GCS with storage.cache_path on local NVMe for hot Parquet page caching.
- Partition hot wide tables across regions by tenant or time bucket (PARTITION ON COLUMNS) so Metasrv can balance write hotspots across Datanodes without single-region lock bottlenecks.
