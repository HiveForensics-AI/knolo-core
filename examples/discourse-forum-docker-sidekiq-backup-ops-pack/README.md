# Discourse Self-Hosted Forum, Launcher Containers, Sidekiq Tuning, S3 Uploads & Upgrades Pack

Original Apache-2.0 engineering runbook covering Discourse app.yml two-container zero-downtime architecture, PostgreSQL/Redis backups, S3 CDN uploads, and mail deliverability.

## Included Skills
- `two-container-zero-downtime-architecture` - Two-Container Data/Web Split for Zero-Downtime Rebuilds
- `s3-object-storage-and-automated-backups` - S3 Uploads/Backups & Off-Site Restore Verification
- `smtp-bounce-webhooks-and-plugin-hygiene` - SMTP Bounce Webhooks & Minimal Official Plugins

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 49af874aa75bbbdf1719dd4692668602c811a20d6aa1d774baaaac6db622af40`)
- Verified `stateRoot`: `sha256-1ea864dfc7ba515f094b33e7e95cd1f93475b18a052eb22f09d561687b59219b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/discourse-forum-docker-sidekiq-backup-ops-pack/build.mjs
node examples/discourse-forum-docker-sidekiq-backup-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
