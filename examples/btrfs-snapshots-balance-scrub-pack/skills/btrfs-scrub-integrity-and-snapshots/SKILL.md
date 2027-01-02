---
name: btrfs-scrub-integrity-and-snapshots
description: Verify end-to-end data checksums with monthly Btrfs scrubs, bound snapshot counts, and disable heavy qgroups unless strictly required.
---
# Scrub Verification & Snapshot Lifecycle

## Integrity & Retention
- Schedule monthly `btrfs scrub start` jobs and alert on any non-zero `uncorrectable_errors` or `csum_errors` via `btrfs device stats --check`.
- Cap total snapshots per filesystem (typically < 100 active snapshots) and delete expired snapshots asynchronously using `btrfs subvolume delete` so extent tree lookups stay fast.
- Keep Btrfs `qgroups` (quotas) disabled unless per-subvolume enforcement is mandatory, as qgroup rescanning causes severe lock contention during snapshot deletion.
