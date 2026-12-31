# Duplicati Client-Side AES-256 Deduplicated Backups, Blocksize Sizing, Verification & Local DB Recovery Pack

Original Apache-2.0 engineering runbook covering Duplicati immutable dblock/dindex uploads, blocksize/dblock-size tuning for large datasets, backup-test-percentage verification, and disaster restore.

## Included Skills
- `blocksize-and-dblock-volume-sizing` - Upfront Blocksize & Remote Volume Sizing for Multi-TB Sets
- `scheduled-verification-and-passphrase-escrow` - Remote Volume Verification & Offline Passphrase Escrow
- `vss-lvm-snapshots-and-db-recreate-hygiene` - Consistent LVM/VSS Snapshots & Local SQLite Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 50edad067c806c30358a69a37e83f61f987bdcd494f0fd535df0d736e0e33def`)
- Verified `stateRoot`: `sha256-2b747163f31054e5e1ee28d4368126f0dc4d8681e2eb3bfe8ea4fb2ec363daf4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/duplicati-encrypted-dedup-remote-backup-pack/build.mjs
node examples/duplicati-encrypted-dedup-remote-backup-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
