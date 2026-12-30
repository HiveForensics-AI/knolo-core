# Cal.com Self-Hosted Scheduling Platform, OAuth Calendar Sync, Prisma Migrations & Timezone Safety Knowledge Pack

Original Apache-2.0 engineering runbook covering Cal.com PostgreSQL/Prisma release migrations, encrypted OAuth credentials, webhook HMAC verification, and reminder CronJobs.

## Included Skills
- `encryption-key-and-oauth-calendar-hygiene` - Immutable OAuth Encryption Keys & Calendar Sync Reliability
- `prisma-migrations-and-connection-pooling` - Pre-Deploy Prisma Migrations & Pooled/Direct DB URL Split
- `webhook-hmac-and-reminder-cron-jobs` - HMAC-Signed Booking Webhooks & Reliable Reminder Triggers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c110c895beaff4879739a91dc233d3c5f2ffdcb635e4692ea21847dbc52d8b4f`)
- Verified `stateRoot`: `sha256-184f02e5ae2dc07e01c10c51d86a0e3435c9d68d5b3990d9f0579793e2a76ac2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/calcom-selfhosted-scheduling-calendar-sync-pack/build.mjs
node examples/calcom-selfhosted-scheduling-calendar-sync-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
