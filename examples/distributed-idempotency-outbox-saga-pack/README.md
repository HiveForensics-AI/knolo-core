# Distributed Idempotency Keys, Transactional Outbox & Saga Compensation Knowledge Pack

Apache-2.0 distributed architecture pack for atomic idempotency keys, transactional outbox event publishing, fencing tokens for distributed locks, and retry jitter.

## Included Skills
- `dist-transactional-outbox-cdc` - TransactionalOutboxRelay, Atomic DB+Event Commits & Idempotent Consumers
- `dist-idempotency-keys-fencing` - API Idempotency Keys, Request-Hash Verification & Fencing Tokens
- `dist-exponential-backoff-jitter-saga` - Full-Jitter Exponential Backoff, Circuit Breakers & Compensatable Sagas

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c52a25cac0227501b32906e15c39ade35a1e2ff88c5a61a10353b9efff569e6e`)
- Verified `stateRoot`: `sha256-d4d1d3e8e6a660a4288128d89449a95671035a757fd768a3f77fe3c38eda4f61`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/distributed-idempotency-outbox-saga-pack/build.mjs
node examples/distributed-idempotency-outbox-saga-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
