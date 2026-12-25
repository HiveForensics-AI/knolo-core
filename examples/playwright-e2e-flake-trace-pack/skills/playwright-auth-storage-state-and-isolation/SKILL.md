---
name: playwright-auth-storage-state-and-isolation
description: Run Playwright suites fast in parallel without cross-test contamination using setup-project storageState and worker-scoped isolated tenants.
---
# Auth Reuse & Parallel Test Isolation

## Parallelism Hygiene
- Authenticate once in a `setup` project via API or login form, persist `storageState` to an ignored temp path, and reuse it across tests instead of re-logging in on every test.
- Isolate mutable state per worker or per test using unique tenant/entity prefixes and API teardown hooks so `fullyParallel: true` never causes race conditions.
- Never share mutable database fixtures between destructive delete tests and read-assertion tests.
