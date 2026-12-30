---
name: feeders-checks-and-correlation
description: Size Gatling CSV/JSON feeders against peak arrival counts and validate response bodies with explicit checks.
---
# Feeder Exhaustion Safety & Response Body Assertions

## Operational Guidance
- Use .circular() or .random() feeders only for idempotent read traffic; for write/signup flows, pre-generate enough unique records for .queue() so Gatling never aborts mid-run on feeder exhaustion.
- Add explicit .check(status().is(200), jsonPath('$.status').is('ok')) on every critical request so application-level GraphQL or JSON error payloads returned with HTTP 200 are caught immediately.
