---
name: playwright-traces-sharding-and-ci-triage
description: Debug CI-only browser failures rapidly with Playwright retain-on-failure/on-first-retry traces, blob report sharding, and route interception.
---
# Trace Artifacts, Sharding & Network Determinism

## CI Diagnostics
- Configure `trace: 'on-first-retry'`, `screenshot: 'only-on-failure'`, and `retries: process.env.CI ? 2 : 0` so every flake captures DOM snapshots, console logs, and network waterfalls without slowing green runs.
- Stub third-party analytics, payment widgets, or slow external APIs via `page.route()` to keep E2E suites deterministic and offline-capable.
- Shard large suites across CI runners (`--shard=1/4`) and merge results with `playwright merge-reports`.
