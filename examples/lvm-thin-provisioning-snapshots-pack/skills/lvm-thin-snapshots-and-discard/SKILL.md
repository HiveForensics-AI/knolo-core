---
name: lvm-thin-snapshots-and-discard
description: Use LVM thin snapshots cleanly by enabling discards/fstrim, aligning chunk sizes to workloads, and pruning old snapshots.
---
# Thin Snapshots & Space Reclamation

## Performance & Reclamation
- Prefer LVM thin snapshots over legacy thick COW snapshots for frequent backups because thin snapshots share blocks with minimal write amplification and do not duplicate writes per snapshot.
- Enable `discards passdown` on SSD-backed thin pools and run periodic `fstrim -av` inside mounted filesystems so deleted files return extents back to the thin pool.
- Choose thin-pool `--chunksize` deliberately: `64 KiB` for snapshot-heavy VM/container workloads, or `512 KiB–1 MiB` for large sequential volumes to reduce metadata size.
