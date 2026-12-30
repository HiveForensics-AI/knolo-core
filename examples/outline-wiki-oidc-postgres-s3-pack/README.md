# Outline Team Knowledge Base OIDC Auth, PostgreSQL Full-Text Search, Redis Collaboration & S3 Media Knowledge Pack

Original Apache-2.0 engineering runbook covering Outline OIDC/SAML SSO, WebSocket Redis scaling, S3 presigned attachment uploads, and automated backup exports.

## Included Skills
- `oidc-sso-and-collection-permissions` - OIDC/SAML SSO Hardening & Least-Privilege Collections
- `s3-presigned-uploads-and-cors` - Private S3 Attachment Buckets & Exact CORS Policies
- `websocket-redis-ha-and-backups` - Redis Collaborative Editing HA & Verified Wiki Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9521c5144b8e8e8b1a815077fe43cf499a66f2bba7e7e8ce650341daee5794c9`)
- Verified `stateRoot`: `sha256-2f7438a82958e6215093cf13a2770f58ed95d086a40cd40a35f6502809560cfe`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/outline-wiki-oidc-postgres-s3-pack/build.mjs
node examples/outline-wiki-oidc-postgres-s3-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
