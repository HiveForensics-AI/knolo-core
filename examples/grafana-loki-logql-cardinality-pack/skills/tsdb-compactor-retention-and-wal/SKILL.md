# TSDB Schema, Compactor Retention & Ingester WAL

## Durable Ingestion & Bounded Object Storage
- Enable ingester Write-Ahead Log (`wal.enabled: true`) on persistent SSDs with `chunk_idle_period: 30m` and `chunk_target_size: 1572864` (~1.5 MB) so un-flushed chunks survive pod restarts without producing tiny fragmented S3 objects.
- Configure `compactor.retention_enabled: true` with explicit `retention_delete_delay: 2h` and verify `compactor.delete_request_store` matches the object storage backend so expired streams are reclaimed reliably.\n