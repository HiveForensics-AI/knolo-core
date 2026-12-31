# GoodJob Ruby on Rails PostgreSQL Background Jobs, Advisory Locks, Cron Schedules & Batches Operations Pack

Original Apache-2.0 engineering runbook covering GoodJob PostgreSQL advisory locks, queue concurrency throttles, PgBouncer session/polling compatibility, and job cleanup hygiene.

## Included Skills
- `advisory-locks-and-pgbouncer-compatibility` - PostgreSQL Advisory Locks & PgBouncer Pool Alignment
- `queue-strings-concurrency-and-cleanup-preservation` - Queue Isolation, Concurrency Keys & Table Bloat Prevention
- `graceful-shutdown-and-cron-idempotency` - Graceful Worker Shutdown & Idempotent Cron Schedules

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b65829d621c85e128a95e388e5da00f1972b7924f780b27e2caff975afc5174b`)
- Verified `stateRoot`: `sha256-7117bf639e255a9c94c7ceb3cdd37ff3ebc811cb4b2de9409341677b811c520c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/goodjob-rails-postgres-advisory-lock-queues-pack/build.mjs
node examples/goodjob-rails-postgres-advisory-lock-queues-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
