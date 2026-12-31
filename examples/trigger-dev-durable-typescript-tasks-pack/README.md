# Trigger.dev Durable TypeScript Background Tasks, Idempotency Keys, Concurrency Queues & Self-Hosted Worker Pack

Original Apache-2.0 engineering runbook covering Trigger.dev task retries/idempotency, per-tenant concurrencyLimit queues, wait-point checkpointing, and self-hosted Docker/K8s scaling.

## Included Skills
- `idempotency-keys-and-scoped-retry-policies` - Deterministic Idempotency Keys & Smart Task Retries
- `per-tenant-concurrency-queues-and-batch-trigger` - Named Concurrency Queues & Rate-Limit-Safe Fan-Out
- `versioned-deploys-and-selfhosted-worker-hygiene` - Immutable Task Deploys & Self-Hosted Infrastructure Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1cda13c40d8724a8ac1508f0a6e93bbb7020623d59ecddf29f44899b8e0b9a6e`)
- Verified `stateRoot`: `sha256-e62f38a6fcf3304141d2793b303e9ab9c386a31cd7c664b048e03c9e31935fc8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/trigger-dev-durable-typescript-tasks-pack/build.mjs
node examples/trigger-dev-durable-typescript-tasks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
