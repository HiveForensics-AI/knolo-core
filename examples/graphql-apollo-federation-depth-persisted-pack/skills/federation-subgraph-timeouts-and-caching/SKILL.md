---
name: federation-subgraph-timeouts-and-caching
description: Prevent one slow subgraph from stalling the entire supergraph gateway.
---
# Federation Subgraph Timeouts & Entity Cache Headers

## Operational Guidance
- Set tight per-subgraph HTTP timeouts and circuit breakers on the Apollo Router, returning partial data with structured errors for non-critical UI panels.
- Run rover supergraph compose checks in CI to block breaking schema changes before subgraph deploys.
