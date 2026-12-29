# Safe Pool Recovery and Non-Destructive Diagnostics

When a pool fails to import after a power outage or controller failure, panicking with forced rewind flags can permanently discard days of valid transactions.

## Strict escalation order for broken pool imports

1. Inspect physical device visibility first (`lsblk`, `zpool import` without flags to list importable pools and missing devices) — NEVER run `zpool create -f` or `zpool labelclear` on any member disk!
2. Test import strictly **read-only** first: `zpool import -o readonly=on -N <pool>` to verify pool health and copy off critical data before attempting any read-write mount.
3. Only if metadata corruption prevents normal import, test transaction-group rewind in read-only dry-run mode FIRST (`zpool import -n -F <pool>`), inspect how many seconds of transactions `-F` would discard, and NEVER jump straight to `-FX` (extreme rewind) without exhausting read-only extraction and taking raw block clones of the disks first.
4. Keep separate intent logs (`SLOG`) strictly on enterprise power-loss-protected (PLP) NVMe/SSD drives — a consumer SSD without PLP lies about `sync` flushes and loses committed synchronous writes on power loss!
