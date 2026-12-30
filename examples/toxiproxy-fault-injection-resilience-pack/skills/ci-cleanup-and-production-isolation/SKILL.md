---
name: ci-cleanup-and-production-isolation
description: Reset Toxiproxy state deterministically after every test case and keep fault proxies strictly out of prod.
---
# Deterministic Test Teardown & Strict Environment Isolation

## Operational Guidance
- Call POST /reset (or delete individual toxics in finally/defer blocks) between test cases so a leftover bandwidth or slow_close toxic never flakes subsequent integration tests.
- Keep Toxiproxy confined to local dev, CI, and dedicated staging environments, never placing an extra stateful test proxy in the live production data path.
