---
name: odirect-alignment-and-fsync-barriers
description: Enforce block-aligned O_DIRECT buffers, parent directory fsync, and power-loss safe atomic renames.
---
# O_DIRECT Sector Alignment, Write Barriers & fsync Durability

## Crash-Consistent Storage Writes
- Align `O_DIRECT` buffer addresses, file offsets, and transfer sizes to the NVMe logical block size (512B or 4096B) queried via `STATX_DIOALIGN` or `BLKSSZGET`.
- After writing a new WAL segment or snapshot file, call `fdatasync(fd)`, atomically `rename()` into place, and `fsync()` the parent directory fd so the directory entry survives sudden power loss.
- Treat `fsync()` EIO/ENOSPC errors as fatal durability failures; never assume dirty page-cache pages remain retryable on Linux after a failed fsync.
