# Passbolt Team OpenPGP Password Manager, GPG Key Recovery, MariaDB/Postgres Backups & SSO Operations Pack

Original Apache-2.0 engineering runbook covering Passbolt OpenPGP server key custody, healthcheck hardening, automated email queue processing, and encrypted DB/GPG backups.

## Included Skills
- `server-gpg-key-custody-and-healthcheck` - Server OpenPGP Key Persistence & Healthcheck Verification
- `email-queue-cron-and-smtp-tls-hygiene` - Reliable Email Queue Processing & Authenticated SMTP
- `consistent-db-and-gpg-key-backups` - Atomic Passbolt Database, GPG & JWT Recovery Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ca1e8b8374728b0739ce4f088d6d338043ea36df424a794310a37c2d4a1e667c`)
- Verified `stateRoot`: `sha256-a468cdda6a07dedc290773860f65f0ad5f37ee5ed5382a8743db076247b8998a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/passbolt-team-openpgp-credential-vault-pack/build.mjs
node examples/passbolt-team-openpgp-credential-vault-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
