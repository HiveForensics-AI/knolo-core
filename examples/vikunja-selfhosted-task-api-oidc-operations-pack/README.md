# Vikunja Self-Hosted Task & Kanban Platform, PostgreSQL/Redis Scaling, OIDC SSO & CalDAV Sync Knowledge Pack

Original Apache-2.0 engineering runbook covering Vikunja PostgreSQL + Redis production setup, OIDC/Keycloak integration, S3 file attachments, and vikunja dump backups.

## Included Skills
- `postgres-redis-and-jwt-secret-persistence` - Vikunja PostgreSQL/Redis Backing & Persistent JWT Secrets
- `oidc-sso-and-registration-controls` - OIDC Single Sign-On & Local Registration Lockdown
- `consistent-dumps-and-attachment-backups` - Consistent Vikunja Backups & Attachment Durability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 552b6979663ea6e63dedf858394eeb507d886bc194feb3892416ef481e5f86e9`)
- Verified `stateRoot`: `sha256-2dcf935438f361855123305e7125f13b60d999a659102cd56573da0f3b8e92b8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vikunja-selfhosted-task-api-oidc-operations-pack/build.mjs
node examples/vikunja-selfhosted-task-api-oidc-operations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
