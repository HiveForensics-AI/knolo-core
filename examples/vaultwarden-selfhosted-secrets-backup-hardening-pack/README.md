# Vaultwarden Self-Hosted Bitwarden Server, PostgreSQL/SQLite WAL Backups & Reverse Proxy Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering Vaultwarden SIGNUPS_ALLOWED lockdown, Argon2id admin token hashing, SQLite online backups, and WebSocket push notifications.

## Included Skills
- `admin-token-argon2-and-signup-lockdown` - Signup Lockdown, Argon2id Admin Token & /admin Isolation
- `atomic-sqlite-or-postgres-encrypted-backups` - Consistent Encrypted Vaultwarden Backups & Restore Drills
- `reverse-proxy-headers-and-websocket-sync` - Reverse Proxy TLS, Real-IP Rate Limiting & Live Sync

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f2514bbae3e696b29ff29779b35c5c1e8e327ec8b51ccd21213ce417599092f8`)
- Verified `stateRoot`: `sha256-38fc46a468e0ff61d6fa835aa9aa126058cc1208996b0ae4dee2a73010177f69`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vaultwarden-selfhosted-secrets-backup-hardening-pack/build.mjs
node examples/vaultwarden-selfhosted-secrets-backup-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
