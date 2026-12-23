# Redpanda CloudStorageTieredSpillover & Retention Hygiene

## Decoupling Hot NVMe From Long-Term History
Redpanda's Cloud Storage (`CloudStorageTieredSpillover`) continuously uploads closed Raft log segments to S3/GCS so brokers keep local NVMe disks lean while serving historical replays directly from object storage.
- Set `redpanda.remote.write=true` and `redpanda.remote.read=true` alongside explicit `retention.local.target.bytes` (or `retention.local.target.ms`) sized to keep local disk usage below 75% under peak ingest.
- Size `cloud_storage_cache_size` to cover active consumer lag plus backfill working sets so historical consumers do not repeatedly re-fetch cold segments from S3.
- Never disable `cloud_storage_enable_remote_write` on topics relying on tiered storage without verifying local disk capacity covers full `retention.ms`.\n