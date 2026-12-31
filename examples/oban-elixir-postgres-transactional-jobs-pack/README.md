# Oban Elixir PostgreSQL Transactional Job Queue, Unique Jobs, Pruning & Multi-Queue Scaling Knowledge Pack

Original Apache-2.0 engineering runbook covering Oban Ecto.Multi atomic job enqueueing, unique/snooze idempotency, Pruner/Lifeline plugins, and PostgreSQL index/vacuum hygiene.

## Included Skills
- `transactional-enqueue-and-idempotent-workers` - Transactional Ecto.Multi Enqueueing & At-Least-Once Idempotency
- `unique-job-keys-and-queue-isolation` - Oban Unique Constraints & Priority Queue Isolation
- `pruner-lifeline-and-postgres-autovacuum` - Oban Pruner, Stager Tuning & PostgreSQL Bloat Prevention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 565d8c608a9aa5ebb01463f8c88a56e2cbd96931b976576c1a30b714066f4ea9`)
- Verified `stateRoot`: `sha256-6f9ae6c4045f57e1ab2b94adabbf07e5b0a3ef3be8ec62993030d07770db70b9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/oban-elixir-postgres-transactional-jobs-pack/build.mjs
node examples/oban-elixir-postgres-transactional-jobs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
