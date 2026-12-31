# Zulip Self-Hosted Team Chat, PostgreSQL Full-Text Search, RabbitMQ Event Queue & Automated Backup Operations Pack

Original Apache-2.0 engineering runbook covering Zulip Puppet/Docker upgrades, RabbitMQ/Memcached/Redis queue health, S3 uploads, and zulip-backup/restore drills.

## Included Skills
- `automated-zulip-backup-and-s3-uploads` - Zulip Scheduled Backups & S3 Media Storage Offload
- `queue-worker-and-tornado-event-health` - Tornado Event Queue & RabbitMQ Worker Health Guardrails
- `oidc-saml-sso-and-safe-release-upgrades` - SSO/SCIM Identity Hygiene & Sequential Zulip Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e9b8a18a9c5a1f077cbb7b87145980214fafd1649ae201b0a26c2e0600440b96`)
- Verified `stateRoot`: `sha256-63eabd807069c9290190b47b6e49db6dcd431e022396da9c4e23b8917fb2405a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zulip-team-chat-topic-streams-operations-pack/build.mjs
node examples/zulip-team-chat-topic-streams-operations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
