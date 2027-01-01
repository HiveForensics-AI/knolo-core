# OpenZFS Pool Layout, ARC/L2ARC Sizing, ZIL/SLOG, Scrubs & Incremental Send/Recv Pack

Original Apache-2.0 engineering runbook covering OpenZFS ashift=12, mirror vs RAIDZ2 IOPS tradeoffs, power-loss-protected SLOG devices, and zfs send/recv replication.

## Included Skills
- `vdev-layout-ashift-and-sync-slog` - ashift=12 Alignment, Mirror vs RAIDZ2 & PLP SLOG Sizing
- `scheduled-scrubs-and-incremental-send-recv` - Monthly ZFS Scrubs & Encrypted Incremental zfs send/recv

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 733af65b7268eefe62752d791a9f982f549a1389385ff9dcc767565da8529b1f`)
- Verified `stateRoot`: `sha256-082f2f6a8aceb8094a9cbd8b63f26434a2bdadda007165ee0ef4c008817878dd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zfs-openzfs-arc-slog-scrub-replication-pack/build.mjs
node examples/zfs-openzfs-arc-slog-scrub-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
