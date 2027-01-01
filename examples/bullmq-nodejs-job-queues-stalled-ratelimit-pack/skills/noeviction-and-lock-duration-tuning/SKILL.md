---
name: noeviction-and-lock-duration-tuning
description: Eliminate mysterious stalled jobs and corrupted Lua queue state.
---
# Redis noeviction Mandate & Lock Duration Sizing

## Operational Guidance
- Run BullMQ exclusively on a dedicated Redis/Valkey instance with maxmemory-policy noeviction—LRU/LFU eviction breaks BullMQ metadata keys catastrophically.
- Set lockDuration comfortably above synchronous CPU blocks (or offload heavy CPU work to sandboxed child processors) so workers renew locks before jobs are falsely marked stalled.
