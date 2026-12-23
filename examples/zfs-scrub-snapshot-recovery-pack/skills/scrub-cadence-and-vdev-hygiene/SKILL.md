# Scrub Cadence, `ashift`, Capacity Ceilings, and Resilvering

Unscrubbed cold data can accumulate latent silent sector errors until a second disk fails during a resilver and destroys the entire pool.

## Preventive pool invariants

- Schedule `zpool scrub <pool>` monthly (or bi-weekly on consumer/high-write drives) and alert immediately on non-zero `CKSUM` repairs, `DEGRADED` vdev status, or stalled scrub progress.
- Set `-o ashift=12` (4K sectors) or `-o ashift=13` (8K NVMe/SSD page size) at vdev creation time — `ashift` CANNOT be changed after a vdev is added without recreating the pool or removing a mirror vdev, and `ashift=9` on 4K drives causes severe write amplification!
- Keep pool utilization strictly below **80%** (ideally `< 75%` for write-heavy VM/DB workloads): above ~80–85%, ZFS's metaslab allocator switches from fast best-fit to first-fit and fragments free space sharply.
- When replacing a failing disk in a RAIDZ or mirror vdev, keep the failing disk ONLINE if still readable and run `zpool replace <pool> <old_dev> <new_dev>` in-place so ZFS can still read surviving good sectors from `<old_dev>` during resilver instead of dropping redundancy completely!
