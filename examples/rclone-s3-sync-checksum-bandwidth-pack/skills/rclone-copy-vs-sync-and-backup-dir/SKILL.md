---
name: rclone-copy-vs-sync-and-backup-dir
description: Prevent catastrophic destination data wipes with rclone by preferring copy over sync, gating sync with --dry-run, and setting --backup-dir + --max-delete.
---
# rclone Anti-Wipe Guardrails

## Data-Safety Rules
- Remember `rclone sync` **deletes** any destination files missing from the source (an empty or unmounted source directory will wipe the entire destination bucket!); default to `rclone copy` unless exact mirroring is required.
- Whenever running `rclone sync`, always run `--dry-run` first, cap blast radius with `--max-delete=100` (or sensible threshold), and route overwritten/deleted objects to `--backup-dir remote:archive/2026-12-26/`.
- Never point `--backup-dir` inside the destination directory being synced.
