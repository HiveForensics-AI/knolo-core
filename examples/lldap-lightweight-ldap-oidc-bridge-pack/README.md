# LLDAP Lightweight Rust LDAP Server, Least-Privilege Bind Accounts & PostgreSQL HA Knowledge Pack

Original Apache-2.0 engineering runbook covering LLDAP read-only bind accounts for Authelia/Grafana/Nextcloud, LDAPS TLS enforcement, and PostgreSQL persistence.

## Included Skills
- `readonly-bind-accounts-and-group-filters` - Least-Privilege Bind Accounts & Scoped LDAP Group Filters
- `ldaps-tls-and-key-seed-persistence` - LDAPS Encryption & Immutable Key-Seed Secret Hygiene
- `postgres-backend-and-automated-backups` - PostgreSQL Persistence & Directory Backup Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fdd1dc690b8f04f5531ed1f659af2e69495ce30126679aaf36e16b923a0ea374`)
- Verified `stateRoot`: `sha256-b580d9f2dbbb68c5db0dad368fb26e5e8b8cc723004235be60d09627e60dfda7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lldap-lightweight-ldap-oidc-bridge-pack/build.mjs
node examples/lldap-lightweight-ldap-oidc-bridge-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
