---
name: spanner-anti-hotspot-primary-keys
description: Avoid single-node write bottlenecks in Google Cloud Spanner by using UUIDv4, bit-reversed sequences, or composite tenant-hashed primary keys.
---
# Cloud Spanner Anti-Hotspot Key Design

## Split Distribution Rules
- Never use monotonically increasing integers (`1, 2, 3...`) or leading timestamps (`created_at` first) as a primary key or leading secondary index column in `spanner`—all new writes pile onto the single rightmost split and saturate one server.
- Use `UUIDv4`, Spanner's native `BIT_REVERSED_POSITIVE` sequence, or `(shard_id, timestamp)` composite keys so inserts fan out evenly across all compute nodes.
- Inspect Key Visualizer heatmaps regularly for bright diagonal write bands or concentrated hot rows.
