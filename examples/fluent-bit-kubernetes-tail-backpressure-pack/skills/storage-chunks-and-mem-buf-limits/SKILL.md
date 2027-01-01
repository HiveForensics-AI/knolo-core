---
name: storage-chunks-and-mem-buf-limits
description: Stop Fluent Bit DaemonSets from OOM-killing during log bursts or sink outages.
---
# Filesystem Buffering, Mem_Buf_Limit & Backpressure Safety

## Operational Guidance
- Configure Fluent Bit storage.type filesystem with explicit Mem_Buf_Limit and storage.max_chunks_up caps so paused outputs spill cleanly to local NVMe instead of exhausting container RAM.
- Persist tail input offsets in a hostPath SQLite DB (DB /var/log/flb_kube.db) with Skip_Long_Lines On so pod restarts resume without re-ingesting gigabytes.
