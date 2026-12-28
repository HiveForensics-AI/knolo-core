# Inngest Durable Steps, Memoization Determinism & Concurrency Keys Knowledge Pack

Original Apache-2.0 engineering runbook covering Inngest `step.run` memoization boundaries, per-tenant concurrency/throttle keys, `step.waitForEvent` timeouts, and signing key verification.

## Included Skills
- `step-memoization-and-determinism` - Inngest step.run Memoization & Side-Effect Isolation
- `concurrency-throttle-and-debounce` - Per-Tenant Concurrency Limits, Throttling & Event Debouncing
- `waitforevent-and-failure-handlers` - step.waitForEvent Correlation, NonRetriableError & onFailure

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b5aacc5361fde4b1cabfd47d9d5f9ed500c5ede0b48430a7a7d087609056b5d1`)
- Verified `stateRoot`: `sha256-9c67538af82a9cec8a784ffc169cd8154cf0d5e3a0d02bd872a373f7e1c572b4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/inngest-step-functions-concurrency-pack/build.mjs
node examples/inngest-step-functions-concurrency-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
