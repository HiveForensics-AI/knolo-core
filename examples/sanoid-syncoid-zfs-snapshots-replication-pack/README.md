# Sanoid & Syncoid ZFS Snapshot Lifecycle, Incremental Send/Receive Replication, Bookmark Resilience & Monitoring Pack

Original Apache-2.0 engineering runbook covering Sanoid declarative ZFS snapshot templates, Syncoid mbuffer/lz4 incremental replication, ZFS bookmarks, and Nagios/Prometheus health checks.

## Included Skills
- `declarative-sanoid-templates-and-autosnap-pruning` - Declarative Sanoid Retention Policies & Pool Headroom
- `syncoid-incremental-send-and-zfs-bookmarks` - Syncoid Incremental Replication & Bookmark Resilience
- `least-privilege-zfs-allow-and-encrypted-raw-sends` - Least-Privilege zfs allow Delegation & Raw Encrypted Sends

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8c95d16d6cec38b2636b0434b31a1477324d1c622499edd492fca5acd764929c`)
- Verified `stateRoot`: `sha256-b15ec5dbca339abad5f4947263e6f54a89067a4b02cc28ddb9714a710329a517`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sanoid-syncoid-zfs-snapshots-replication-pack/build.mjs
node examples/sanoid-syncoid-zfs-snapshots-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
