---
name: litestream-s3-sync-and-retention
description: Balance RPO against S3 API costs in Litestream by tuning sync-interval, snapshot-interval, retention, and least-privilege IAM bucket policies.
---
# S3 Replica Cost, RPO & Security

## Replica Configuration
- Tune `sync-interval` intentionally (`1s` gives 1-second RPO on busy databases, while `5s–10s` slashes S3 PUT costs by 5–10x on low-criticality services) alongside `snapshot-interval: 24h` and `retention: 72h`.
- Enforce S3 server-side encryption (SSE-S3 or SSE-KMS) and scope the Litestream IAM role strictly to `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject`, and `s3:ListBucket` on its dedicated `prefix/*`.
- Expose Litestream's Prometheus metrics endpoint (`addr: ":9095"`) and alert on `litestream_replica_validation_total` errors or rising `litestream_wal_size`.
