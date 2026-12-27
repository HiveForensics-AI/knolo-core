---
name: harbor-retention-and-garbage-collection
description: Reclaim terabytes of stale OCI layers in Harbor safely using automated tag retention rules paired with scheduled online Garbage Collection.
---
# Retention & Blob Garbage Collection

## Storage Governance
- Pair **Tag Retention** rules (e.g. retain last 20 pulled/pushed tags for dev/PR repos, keep all `v*` release tags forever) with weekly **Garbage Collection** (`delete untagged artifacts: true`) because deleting tags only removes manifest pointers until GC reclaims orphaned blobs.
- Test retention rules in **Dry Run** mode before enabling schedules so active production base images are never purged.
- Schedule Harbor GC during low-push maintenance windows and monitor PostgreSQL/Redis health alongside blob store usage.
