---
name: stripe-pattern-and-metadata-placement
description: Match BeeGFS stripe counts and chunk sizes to small-file vs large-checkpoint HPC I/O.
---
# Directory Stripe Patterns & Metadata NVMe Placement

## Operational Guidance
- Place BeeGFS metadata targets (MDTs) on low-latency enterprise NVMe mirrors formatted with ext4/small-inodes and enable buddy mirroring for metadata resilience.
- Use beegfs-ctl --setpattern to keep stripe count at 1 for small-file directories while widening stripe count and 1MB-4MB chunk size on large parallel checkpoint directories.
