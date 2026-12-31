---
name: ephemeral-sessions-and-optimistic-version-fencing
description: Use Oxia ephemeral keys and expectedVersionId compare-and-swap mutations for split-brain-safe leader locks.
---
# Ephemeral Session Leases & ExpectedVersionId Fencing

## Operational Guidance
- Bind distributed locks and service registrations to Oxia ephemeral keys with tuned sessionTimeout so crashed workers automatically release leases when heartbeats stop.
- Always guard critical metadata state transitions with expectedVersionId (optimistic concurrency control) and monotonic sequence keys to prevent stale leaders from overwriting newer epochs.
