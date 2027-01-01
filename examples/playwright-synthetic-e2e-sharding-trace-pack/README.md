# Playwright Deterministic E2E Sharding, Trace Artifacts & Flake Quarantine Pack

Original Apache-2.0 engineering runbook covering Playwright storageState auth reuse, CI --shard parallelization, on-first-retry traces, and web-first locator hygiene.

## Included Skills
- `web-first-assertions-and-storage-state` - Web-First Auto-Retrying Assertions & Auth storageState Reuse
- `ci-sharding-and-on-first-retry-traces` - CI Shard Parallelization, Blob Report Merging & Trace Capture

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 19e8538a536b25cc52e85afe0d430ba9250a55294cb2eafcb60e6fa5251f18ec`)
- Verified `stateRoot`: `sha256-3c2c852f29cccae8651e83c63f2b477d0633c9129127739dc042c3d6c5fbebcb`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/playwright-synthetic-e2e-sharding-trace-pack/build.mjs
node examples/playwright-synthetic-e2e-sharding-trace-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
