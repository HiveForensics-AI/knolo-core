---
name: ost-deactivation-and-lfsck-recovery
description: Evacuate degraded OSTs gracefully and verify FID/OI consistency online.
---
# Safe OST Drain/Deactivation & Online LFSCK

## Operational Guidance
- Mark failing OSTs max_create_count=0 on the MDS to stop new allocations, migrate existing objects with lfs migrate, and keep backups of MGS/MDT configuration logs.
- Use lctl lfsck_start for online namespace/layout checks rather than taking prolonged cluster-wide downtime unless offline e2fsck/zpool scrub is required.
