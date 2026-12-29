# TSDB Head Memory, WAL Replay, and OOM Recovery

Prometheus keeps the active 2-hour head block in RAM and journals incoming samples to the Write-Ahead Log (`wal/`). High series churn explodes both RAM usage and restart replay duration.

## Diagnosing high memory and slow restarts

- Distinguish steady active series (`prometheus_tsdb_head_series`) from high **series churn** (ephemeral batch pods or changing labels spawning millions of short-lived series inside each 2-hour window before head compaction runs).
- Enable `--storage.tsdb.wal-compression` (Snappy compression cuts WAL disk I/O roughly in half with minimal CPU overhead) and check `prometheus_tsdb_head_chunks_created_total` vs `prometheus_tsdb_compactions_failed_total`.
- Size container RAM to at least ~2–3x steady head memory so 2-hour compaction and concurrent PromQL queries do not trigger Linux OOM killer loops (`wal/` replay on restart temporarily peaks RAM higher than steady state!).
- Never share a local TSDB data directory across two Prometheus processes or place TSDB on NFS/SMB network filesystems (POSIX mmap/fsync semantics corrupt blocks).
