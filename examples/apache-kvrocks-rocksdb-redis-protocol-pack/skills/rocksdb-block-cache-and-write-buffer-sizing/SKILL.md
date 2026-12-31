---
name: rocksdb-block-cache-and-write-buffer-sizing
description: Size Kvrocks RocksDB block_cache_size, write_buffer_size, and max_background_jobs for NVMe workloads.
---
# RocksDB Block Cache, Write Buffers & Compaction Concurrency

## Operational Guidance
- Allocate 50-65% of container RAM to rocksdb.block_cache_size with cache_index_and_filter_blocks=yes and bloom filters enabled so hot point reads hit RAM while cold terabytes remain on NVMe.
- Tune rocksdb.max_background_jobs, max_write_buffer_number, and level0_slowdown_writes_trigger together so write bursts do not stall Redis clients during L0->L1 compaction.
