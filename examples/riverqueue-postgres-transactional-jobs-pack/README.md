# River (RiverQueue) Go Transactional PostgreSQL Job Queues, Periodic Jobs & Snooze/Retry Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering RiverQueue InsertTx atomic job enqueueing, per-queue worker concurrency, unique-job deduplication, and PostgreSQL vacuuming.

## Included Skills
- `transactional-inserttx-and-unique-opts` - Atomic InsertTx Outbox Pattern & Unique-Job Deduplication
- `queue-isolation-and-job-timeouts` - SLA Queue Segmentation, Worker Caps & Explicit Job Timeouts
- `cleaner-retention-and-autovacuum-tuning` - Completed-Job Pruning & PostgreSQL Autovacuum Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5bdf6d47aab438c6068194db20158ac9005cb6e89c3363daf23ec233ff8feebc`)
- Verified `stateRoot`: `sha256-ac4ff34bf3e36f3660dbd706b5c61b10b6a84d1d804dcfeb9a5075acfabe7f09`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/riverqueue-postgres-transactional-jobs-pack/build.mjs
node examples/riverqueue-postgres-transactional-jobs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
