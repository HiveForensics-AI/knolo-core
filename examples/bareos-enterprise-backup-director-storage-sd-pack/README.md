# Bareos Enterprise Backup Suite, Director/SD/FD TLS, PostgreSQL Catalog & Restore Drills Pack

Original Apache-2.0 engineering runbook covering Bareos modular config, PSK/X.509 TLS enforcement, PostgreSQL catalog backups, Always-Incremental pools, and bconsole verification.

## Included Skills
- `always-incremental-and-pool-retention` - Always-Incremental Pools & Consolidation Scheduling
- `tls-psk-x509-and-catalog-protection` - Director/SD/FD TLS Hardening & Catalog Backup Safety
- `bconsole-verify-and-restore-testing` - Automated Verify Jobs & Headless Restore Testing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 88d68c3ce06c4770788702a7edce64455f3c43791aa559f1f00798de2a8fd947`)
- Verified `stateRoot`: `sha256-7ae894c98f94e16ce20b45e48f7576a9c61880896d7d5b0dcc18868e0232fbcf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bareos-enterprise-backup-director-storage-sd-pack/build.mjs
node examples/bareos-enterprise-backup-director-storage-sd-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
