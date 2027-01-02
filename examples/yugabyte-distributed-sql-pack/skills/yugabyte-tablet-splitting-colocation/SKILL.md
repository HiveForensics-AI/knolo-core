# YugabyteDB Tablet Splitting & Colocated Tables

## Operational Rules
- Enable database or tablegroup colocation for microservices with hundreds of small relational tables so they share a single Raft tablet instead of consuming thousands of tablet peers and RAM overhead.
- Reserve hash-sharded or range-sharded multi-tablet layouts for large high-throughput tables (>10 GB or >10k ops/s) and let automatic tablet splitting scale tablets smoothly as data grows.
- Choose range partitioning (`ASC`/`DESC`) on primary keys queried by range scans or `ORDER BY`; use hash partitioning when uniform write distribution across nodes is required.
- Monitor total tablets per TServer and stay well below the per-core tablet budget so Raft heartbeats do not crowd out user RPCs.

## Verification Checklist
- Confirm TServer UI shows balanced tablet leader counts across zones and zero under-replicated tablets.
- Verify small reference tables live in a colocated tablegroup rather than individual multi-tablet shards.\n