---
name: btrfs-filtered-balance-and-enospc
description: Prevent Btrfs metadata exhaustion ENOSPC lockups by running filtered data balances (-dusage) and keeping unallocated disk space.
---
# Btrfs Filtered Balance & ENOSPC Prevention

## Space Allocation Rules
- Monitor `btrfs filesystem usage /mount` rather than plain `df -h`, ensuring at least 10-15% **Unallocated** space remains so `btrfs` can allocate new metadata chunks.
- Never run unfiltered `btrfs balance start /mount` on large production volumes (which rewrites every byte and destroys SSD endurance); run targeted filtered balances like `btrfs balance start -dusage=50 -dlimit=10 /mount`.
- Keep `metadata` in `DUP` (single disk) or `RAID1`/`RAID1C3` (multi-disk) and avoid Btrfs RAID5/6 for critical production data due to write-hole risks.
