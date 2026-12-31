---
name: walg-s3-continuous-archiving-and-clone-drills
description: Enable Spilo WAL-G S3 continuous WAL shipping and verify point-in-time recovery via declarative CRD clones.
---
# Spilo WAL-G S3 Archiving & Declarative PITR Clone Drills

## Operational Guidance
- Configure WAL_S3_BUCKET, BACKUP_SCHEDULE, and BACKUP_NUM_TO_RETAIN in the operator ConfigMap (with IRSA/Workload Identity rather than static AWS keys) so Spilo streams compressed WAL segments continuously.
- Validate backup integrity regularly by creating an isolated staging postgresql CRD with spec.clone pointing to a recent timestamp and confirming tables query cleanly.
