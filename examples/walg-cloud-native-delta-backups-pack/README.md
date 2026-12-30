# WAL-G Cloud-Native PostgreSQL/MySQL Delta Backups, Parallel Prefetch & S3 KMS Encryption Knowledge Pack

Original Apache-2.0 engineering runbook covering WAL-G page-level delta backups, parallel WAL upload/prefetch concurrency, GPG/KMS encryption, and safe retain policies.

## Included Skills
- `delta-backups-and-chain-length-caps` - Page-Level Delta Backups & Bounded Delta Chain Lengths
- `wal-prefetch-and-parallel-recovery` - Parallel WAL Prefetching & Fast Replica Recovery
- `kms-encryption-and-safe-retain-policies` - KMS/Libsodium Archive Encryption & Safe Retain Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 236ae3c0398c06d2622f3d1f261588ab9831a50cd5ed06e47176bdc62c0f874d`)
- Verified `stateRoot`: `sha256-fe3512ad024f2c43fad2a96096fc794603d2dd179fe0eb48a085ed5fbd250404`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/walg-cloud-native-delta-backups-pack/build.mjs
node examples/walg-cloud-native-delta-backups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
