---
name: nexus-cleanup-policies-and-blob-compact
description: Reclaim disk and S3 space in Sonatype Nexus reliably by chaining Cleanup Policies, Docker Delete Unused Manifests, and Compact Blob Store scheduled tasks.
---
# Storage Cleanup & Blob Compaction

## Disk Space Hygiene
- Remember deleting components or running Nexus **Cleanup Policies** only **soft-deletes** metadata references—you **must** schedule a **Admin - Compact blob store** task afterward to physically reclaim disk/S3 space.
- For Docker Hosted/Proxy repos, schedule the exact 3-step sequence: (1) Cleanup Policy -> (2) `Docker - Delete unused manifests and images` -> (3) `Admin - Compact blob store`.
- Separate Blob Stores by repository type/lifecycle (`docker-blob`, `maven-releases-blob`, `proxy-cache-blob`) so high-churn proxy caches never fragment release storage.
