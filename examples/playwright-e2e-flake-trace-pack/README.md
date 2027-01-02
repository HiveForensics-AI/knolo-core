# Playwright Auto-Waiting Locators, Storage State Isolation & Trace Viewer Triage Knowledge Pack

Reliable browser end-to-end testing standards for Playwright role-based locators, parallel test isolation, network mocking, and CI trace artifacts.

## Included Skills
- `playwright-locators-and-web-first-assertions` - Role/TestId Locators, Web-First Assertions & Banning waitForTimeout
- `playwright-auth-storage-state-and-isolation` - StorageState Auth Reuse, Per-Worker Fixtures & Data Isolation
- `playwright-traces-sharding-and-ci-triage` - On-First-Retry Traces, CI Sharding & Deterministic Network Stubbing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cbed766373e3c577aca9fc755488beec04b18ddd81958edfcb0b07a5708d9857`)
- Verified `stateRoot`: `sha256-1e5d78bfb14cbc20d602f4878abd8a5f4444b16f7229486751e9fd4034632987`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/playwright-e2e-flake-trace-pack/build.mjs
node examples/playwright-e2e-flake-trace-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
