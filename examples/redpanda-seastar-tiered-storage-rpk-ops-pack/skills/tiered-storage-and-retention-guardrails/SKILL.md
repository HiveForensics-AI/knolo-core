---
name: tiered-storage-and-retention-guardrails
description: Retain months of Kafka-compatible streams on S3 with bounded local SSD usage.
---
# Cloud Storage Tiering & Local Cache Eviction Guardrails

## Operational Guidance
- Configure cloud_storage_enabled=true alongside explicit retention.local.target.bytes so hot segments stay on NVMe while cold segments offload transparently to S3/GCS.
- Track vectorized_storage_disk_free_bytes and alert well before storage_min_free_bytes blocks producer writes.
