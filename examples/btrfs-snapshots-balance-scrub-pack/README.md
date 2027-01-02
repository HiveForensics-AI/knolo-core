# Btrfs Copy-on-Write Snapshots, Filtered Balance, Scrubs & qgroup Overhead Knowledge Pack

Linux Btrfs storage engineering practices for snapshot retention limits, filtered chunk balancing, scheduled scrub integrity checks, and database CoW tuning.

## Included Skills
- `btrfs-filtered-balance-and-enospc` - Filtered Chunk Balance, Metadata Headroom & Avoiding Full-Disk ENOSPC
- `btrfs-scrub-integrity-and-snapshots` - Scheduled Scrub Bit-Rot Checks, Read-Only Snapshots & qgroup Performance
- `btrfs-nocow-databases-and-send-receive` - chattr +C for VM/DB Files, Incremental send|receive & Mount Options

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: db1d5e3190a668d2b8f560f8d4a5a9f066d8ff0d49071cc51f9d1ab46445e524`)
- Verified `stateRoot`: `sha256-f971c293dcc628b07fffe1b783f2d81195732fd3b66ba756ddcaaf27266c8ce9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/btrfs-snapshots-balance-scrub-pack/build.mjs
node examples/btrfs-snapshots-balance-scrub-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
