# Bacula Backup Architecture, Director/SD/FD TLS, Volume Pools, Catalog DR & Verification Pack

Original Apache-2.0 engineering runbook covering Bacula Director/SD/FD separation, accurate backups, catalog bootstrap (.bsr) DR, volume recycling, and verify jobs.

## Included Skills
- `pool-retention-and-accurate-backups` - Pool Volume Recycling & Accurate Incremental Backups
- `tls-encryption-and-catalog-bsr-dr` - End-to-End Daemon TLS & Off-Site Catalog Bootstrap Files
- `bconsole-config-checks-and-restore-drills` - Config Validation, Verify Jobs & Automated Restore Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b39edc6fae8d12d712d1e3410c6d9ff7f0c276d5ebcbfb34b27634766cca2373`)
- Verified `stateRoot`: `sha256-2bca0ec51fb63f2314a431ab4f4616b35d36297abca9469f4fdec48faccaaa61`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bacula-enterprise-director-storage-volumes-pack/build.mjs
node examples/bacula-enterprise-director-storage-volumes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
