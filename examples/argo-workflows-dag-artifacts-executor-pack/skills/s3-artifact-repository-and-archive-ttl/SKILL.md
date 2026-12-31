---
name: s3-artifact-repository-and-archive-ttl
description: Pass large intermediate datasets via S3 artifacts with bucket lifecycle expiry instead of Kubernetes output parameters.
---
# S3 Artifact Passing, Checksums & Automatic Lifecycle Expiry

## Operational Guidance
- Keep output parameters small (under a few KiB) and route large datasets through the configured S3/GCS artifactRepository with archiveLogs: true so Workflow CRD status stays well below the 1 MiB etcd object limit.
- Enable S3 bucket lifecycle rules aligned with workflow retention and configure Argo Workflow Archive (PostgreSQL) with ttlStrategy.secondsAfterCompletion to prune finished CRDs.
