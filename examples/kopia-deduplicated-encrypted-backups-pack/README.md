# Kopia Content-Addressable Encrypted Backups, Maintenance Safety & Restore Drills Knowledge Pack

Original Apache-2.0 engineering runbook covering Kopia repository encryption, retention policies, safe repository maintenance/compaction, and automated integrity verification.

## Included Skills
- `content-addressable-encryption-and-object-lock` - Kopia AEAD Encryption & Ransomware-Resistant S3 Object Lock
- `single-owner-maintenance-and-retention` - Single-Owner Repository Maintenance & GFS Retention Policies
- `snapshot-verify-and-restore-drills` - Automated Blob Verification & Isolated Restore Testing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3958dbe5cad9e6872fd08d9989bdcaa5a9ab1fd962b6d533ae757e567f13fac1`)
- Verified `stateRoot`: `sha256-caec16573903a4fe91b876763f4a6ff7cc4579e054e4e2ee3b82342f985ffa0f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kopia-deduplicated-encrypted-backups-pack/build.mjs
node examples/kopia-deduplicated-encrypted-backups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
