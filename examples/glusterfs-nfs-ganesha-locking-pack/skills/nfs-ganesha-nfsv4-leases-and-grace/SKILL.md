---
name: nfs-ganesha-nfsv4-leases-and-grace
description: Keep user-space NFS-Ganesha exports reliable during HA failovers by enforcing NFSv4.1+, tuning Grace_Period, and applying Root_Squash.
---
# NFS-Ganesha Export Hardening & Failover Grace

## Export Standards
- Prefer **NFSv4.1 / v4.2** (`Protocols = 4;`) over legacy NFSv3 in `ganesha` so locking, state recovery, and firewall traversal consolidate onto single TCP port `2049` without fragile `rpcbind`/`statd`/`lockd` sidecar ports.
- Configure shared recovery state (`RecoveryBackend = rados_cluster` or shared DB/FS) and aligned `Lease_Lifetime` / `Grace_Period` (typically 60–90s) so clients reclaim open file locks cleanly after an HA node failover.
- Keep `Squash = Root_Squash` and explicit CIDR `CLIENT` allowlists on every `EXPORT` block (using `No_Root_Squash` only for dedicated trusted hosts).
