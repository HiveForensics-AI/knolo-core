---
name: fuse-client-and-xfs-brick-tuning
description: Format GlusterFS bricks cleanly and tune client performance translators for small vs large files.
---
# XFS Brick Formatting & FUSE Client Mount Tuning

## Operational Guidance
- Format underlying XFS bricks with -i size=512 (and aligned stripe widths) mounted with noatime,inode64, and never allow applications to write directly to raw brick directories.
- Tune network.ping-timeout, performance.cache-size, and client.event-threads via gluster volume set while validating metadata-heavy workloads with md-cache.
