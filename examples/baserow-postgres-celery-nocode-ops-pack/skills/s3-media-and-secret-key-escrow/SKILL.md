---
name: s3-media-and-secret-key-escrow
description: Store Baserow user files on S3/CloudFront and persist SECRET_KEY and BASEROW_JWT_SIGNING_KEY immutably.
---
# S3 Media Offload & Immutable Cryptographic Key Escrow

## Operational Guidance
- Configure AWS_STORAGE_BUCKET_NAME (S3/R2/MinIO) for Baserow uploaded user files and exported CSV snapshots so stateless worker pods require zero shared NFS mounts.
- Persist SECRET_KEY and BASEROW_JWT_SIGNING_KEY in an external secrets manager and lock down public signup (BASEROW_PUBLIC_URL + admin invite-only settings) when running an internal team workspace.
