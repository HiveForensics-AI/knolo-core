# Solid Queue Rails Database-Backed Jobs, FOR UPDATE SKIP LOCKED Polling, Recurring Tasks & Mission Control Pack

Original Apache-2.0 engineering runbook covering Solid Queue separate queue DB isolation, worker/dispatcher sizing, concurrency controls, and finished-job cleanup.

## Included Skills
- `dedicated-queue-database-and-skip-locked` - Dedicated Queue Database & SKIP LOCKED Concurrency
- `worker-dispatcher-pools-and-concurrency-limits` - Worker Pool Isolation, Polling Intervals & Concurrency Guards
- `clear-finished-jobs-and-failed-execution-triage` - Finished-Job Batch Pruning & Mission Control Operational Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0552f1c8a922403179d38fe1c45ba183d0859fb394b43dd23d6ccee67e4c49e9`)
- Verified `stateRoot`: `sha256-f19e94096e4011d444a5ea590ee421a4fb3e61cf66565d8593602551efe0c1cc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/solid-queue-rails-skip-locked-postgres-mysql-pack/build.mjs
node examples/solid-queue-rails-skip-locked-postgres-mysql-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
