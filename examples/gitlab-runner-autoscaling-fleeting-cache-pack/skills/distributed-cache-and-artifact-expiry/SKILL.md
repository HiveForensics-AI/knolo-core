---
name: distributed-cache-and-artifact-expiry
description: Accelerate CI builds without unbounded object-store growth.
---
# S3 Distributed Build Caches & Artifact Expiration Caps

## Operational Guidance
- Configure Runner S3/GCS distributed caches keyed by lockfile hash (cache:key:files) with fallback keys and strict artifacts:expire_in policies.
- Set sensible job timeouts and Kubernetes pod memory/CPU requests so runaway test suites cannot starve co-located CI workers.
