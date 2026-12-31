---
name: btrfs-scrub-metadata-dup-and-restore-drills
description: Schedule monthly btrfs scrub checksum audits on both source and backup targets and verify subvolume restores.
---
# Btrfs Scrub Integrity Audits & Metadata Profile Hygiene

## Operational Guidance
- Schedule periodic btrfs scrub start on both primary and backup filesystems (alerting on any uncorrectable csum errors) and use DUP or RAID1 metadata profiles even on single-disk backup targets.
- Document and rehearse restoring a read-write snapshot via btrfs subvolume snapshot (or btrbk resume/receive) so accidental deletions recover in seconds.
