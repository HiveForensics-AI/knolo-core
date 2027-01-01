---
name: trivy-deployment-gates-and-online-gc
description: Block critical CVEs at pull time and reclaim orphaned object-store layers.
---
# Trivy Vulnerability Gates & Scheduled Blob Garbage Collection

## Operational Guidance
- Enable Harbor Prevent Vulnerable Images from Running on production projects with Trivy scanning on push and daily DB updates.
- Schedule Harbor Garbage Collection (including untagged artifacts) during low-write windows while verifying Redis/PostgreSQL health.
