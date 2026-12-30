---
name: tsavorite-store-memory-and-index-sizing
description: Size Garnet's main-store and object-store memory, index, and page parameters to match raw strings vs data structures.
---
# Tsavorite Main-Store vs. Object-Store Memory Partitioning

## Operational Guidance
- Budget --memory (raw strings/bitmaps) and --obj-memory (Hashes, Lists, Sets, Sorted Sets) separately based on workload telemetry, and size --index / --obj-index power-of-two hash buckets to avoid hash-chain collisions.
- Keep --page and --segment sized for your average value length so small-key caches do not waste RAM in oversized mutable pages while large values spill cleanly.
