---
name: gc-retention-rules-and-s3-lifecycle
description: Define per-branch lakeFS garbage collection rules and run Spark GC jobs without conflicting S3 lifecycle wipes.
---
# Branch-Aware lakeFS GC Rules & S3 Lifecycle Coordination

## Operational Guidance
- Configure explicit lakeFS GC retention rules per branch prefix (for example default_retention_days: 14, main: 30, experiment-*: 3) and schedule the lakeFS Spark GC job regularly to sweep unreferenced S3 objects.
- Disable raw S3 bucket-level expiration rules on lakeFS-managed storage namespaces because deleting underlying objects behind lakeFS metadata corrupts historical commits and active branches.
