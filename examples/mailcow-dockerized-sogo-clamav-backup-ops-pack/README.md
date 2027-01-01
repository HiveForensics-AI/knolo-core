# mailcow: dockerized Full Mail Suite, ACME TLS, SOGo, ClamAV Sizing & Backup/Restore Pack

Original Apache-2.0 engineering runbook covering mailcow container orchestration, memory sizing, helper-script encrypted backups, custom Postfix/Rspamd overrides, and safe upgrades.

## Included Skills
- `compose-override-and-memory-sizing` - Compose Overrides, ClamAV/Solr Memory Sizing & Reverse Proxy
- `acme-san-and-dns-deliverability-checks` - ACME SAN Certificates & Full SPF/DKIM/DMARC/TLSA Setup
- `helper-script-backups-and-upgrade-runbook` - Automated backup_and_restore.sh & Zero-Surprise Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d3c05eeecc9a9f6c7800136196c457bc9c1b76a79fc454fd8ae42a78273515aa`)
- Verified `stateRoot`: `sha256-e726a48d4684678671e31de71bcac89762b1aa381a798a98b34654dc189518f0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mailcow-dockerized-sogo-clamav-backup-ops-pack/build.mjs
node examples/mailcow-dockerized-sogo-clamav-backup-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
