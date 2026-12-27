---
name: harbor-proxy-cache-and-replication
description: Eliminate upstream Docker Hub pull rate-limit outages and speed up cluster pulls with Harbor Proxy Cache projects and event-based replication.
---
# Pull-Through Proxy Cache & Geo-Replication

## Availability & Speed
- Set up Harbor **Proxy Cache** projects fronting Docker Hub, GHCR, Quay, and `registry.k8s.io` (authenticated with upstream service tokens) so Kubernetes clusters pull locally with zero upstream rate-limit failures.
- Use event-based **Replication** rules to mirror promoted production images across DR regions automatically, verifying bandwidth limits and filter tags.
- Back Harbor blob storage with S3/GCS/MinIO object storage rather than local node disks for effortless HA scaling.
