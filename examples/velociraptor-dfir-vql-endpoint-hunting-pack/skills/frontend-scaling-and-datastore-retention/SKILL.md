---
name: frontend-scaling-and-datastore-retention
description: Keep Velociraptor server datastore on fast encrypted NVMe with retention cleanup and offline collector exports.
---
# Datastore Retention Pruning & Forensically Sound Evidence Exports

## Operational Guidance
- Monitor Velociraptor server datastore disk usage and run scheduled Server.Utils.DeleteOldHunts / artifact retention pruning so multi-gigabyte memory/MFT collections archive to WORM S3 buckets cleanly.
- Export critical incident evidence packages with SHA-256 chain-of-custody hashes directly from Velociraptor notebooks into immutable case-management storage.
