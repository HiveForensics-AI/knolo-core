---
name: stateful-scenarios-and-fault-simulation
description: Model multi-step API retries, 429 backoff, and webhook callbacks using WireMock Scenarios and fixed/lognormal delays.
---
# Stateful Retry Scenarios & Realistic Fault Simulation

## Operational Guidance
- Use WireMock Scenarios (scenarioName, requiredScenarioState, newScenarioState) to test 503-then-200 retry recovery, OAuth token refresh after 401, and idempotent polling state machines deterministically.
- Simulate real upstream failures with chunkedDribbleDelay, CONNECTION_RESET_BY_PEER, and lognormal response latency distributions to validate HTTP client timeouts and retry-after header parsing.
