---
name: immutable-module-caching-and-s3-storage
description: Back Athens with S3/GCS object storage so CI builds remain reproducible even if upstream Git tags vanish.
---
# Immutable Go Module Caching & Durable S3/GCS Storage

## Operational Guidance
- Configure ATHENS_STORAGE_TYPE=s3 (or gcs) with bucket versioning enabled so every fetched Go module zip, .mod, and .info file is stored immutably and survives upstream repository deletions or GitHub outages.
- Set ATHENS_SINGLE_FLIGHT_TYPE=redis (or etcd) across multi-replica Athens deployments so concurrent CI builds requesting a brand-new module version do not stampede upstream VCS hosts.
