---
name: immutable-datastore-and-environment-pinning
description: Back Metaflow with S3/GCS datastores and pin Python/CUDA packages via @pypi/@conda decorators.
---
# Content-Addressed Datastores & Hermetic @pypi/@conda Pinning

## Operational Guidance
- Configure METAFLOW_DEFAULT_DATASTORE=s3 (or gcs/azure) with a centralized Metadata Service so every step artifact, model checkpoint, and @card report is content-addressed, immutable, and inspectable via Metaflow Client API.
- Pin explicit library versions per step using @pypi / @conda decorators (rather than relying on mutable shared base images) so local prototypes and remote @kubernetes/@batch steps execute identically.
