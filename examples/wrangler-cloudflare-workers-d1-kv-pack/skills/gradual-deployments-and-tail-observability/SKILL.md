---
name: gradual-deployments-and-tail-observability
description: Roll out Worker versions progressively with wrangler versions deploy and structured Workers Logs/Tail.
---
# Gradual Version Rollouts & Sub-Second Rollback Hygiene

## Operational Guidance
- Use wrangler versions upload followed by wrangler versions deploy (for example 10% -> 50% -> 100%) instead of blind 100% overwrites so error-rate spikes roll back instantaneously to the prior version ID.
- Enable structured JSON logging with Workers Observability (observability.enabled=true, head_sampling_rate) and Tail Workers/Logpush so edge 5xx errors and CPU-time limit breaches alert immediately.
