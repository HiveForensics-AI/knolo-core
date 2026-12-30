---
name: s3-storage-and-query-depth-bounds
description: Offload media uploads to S3/R2 storage plugins and cap GraphQL/REST population depth against N+1 queries.
---
# S3 Media Plugins & Relationship Population Depth Caps

## Operational Guidance
- Attach the official S3/R2/GCS storage adapter to all Payload upload collections so stateless containers store zero media on ephemeral container disks.
- Set conservative defaultDepth and maxDepth on Payload collections and select explicit fields on relationship queries to prevent deeply nested cyclic population from hammering PostgreSQL.
