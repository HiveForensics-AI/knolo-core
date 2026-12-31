# btrbk Btrfs Atomic Snapshots, Incremental Send/Receive Over SSH, Retention Policies & Scrub Verification Pack

Original Apache-2.0 engineering runbook covering btrbk declarative subvolume retention, restricted ssh_filter_btrbk.sh replication, parent-snapshot hygiene, and btrfs scrub checks.

## Included Skills
- `declarative-retention-and-common-parent-safety` - Declarative btrbk Retention & Common-Parent Preservation
- `restricted-ssh-filter-and-stream-compression` - Restricted ssh_filter_btrbk.sh & Compressed Stream Transfers
- `btrfs-scrub-metadata-dup-and-restore-drills` - Btrfs Scrub Integrity Audits & Metadata Profile Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5aead66e41c4011942eccb287f3f7448f233f9827a370b771cbb5de5db0a6241`)
- Verified `stateRoot`: `sha256-0f3f114f40e4b47f07e8679d066c21f4a73e390339f3b33096f3b37314ce69a0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/btrbk-btrfs-incremental-snapshots-replication-pack/build.mjs
node examples/btrbk-btrfs-incremental-snapshots-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
