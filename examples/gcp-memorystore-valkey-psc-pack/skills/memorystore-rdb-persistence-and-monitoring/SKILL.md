---
name: memorystore-rdb-persistence-and-monitoring
description: Keep GCP Memorystore healthy by configuring off-peak maintenance windows, deliberate RDB persistence, and Cloud Monitoring alerts on evictions and CPU.
---
# Persistence & Observability

## Operations
- Enable **RDB Persistence** (`1h`/`6h`/`12h` snapshot period) on stateful session/metadata instances while keeping it disabled on pure ephemeral caches to avoid snapshot fork latency and RAM spikes.
- Set off-peak `maintenance_policy` windows and monitor Cloud Monitoring metrics: `memory/usage_ratio > 0.75`, `stats/evicted_keys`, `stats/cache_hit_ratio`, `cpu/utilization`, and `clients/connected`.
- Right-size shard counts in Memorystore for Valkey Cluster based on single-threaded main-loop CPU saturation as well as total RAM.
