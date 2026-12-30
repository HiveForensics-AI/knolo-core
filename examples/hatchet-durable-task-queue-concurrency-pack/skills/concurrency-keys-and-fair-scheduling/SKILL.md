---
name: concurrency-keys-and-fair-scheduling
description: Configure Hatchet per-tenant concurrency keys and GROUP_ROUND_ROBIN strategies to stop noisy-neighbor starvation.
---
# Per-Tenant Concurrency Limits & Fair-Queue Isolation

## Operational Guidance
- Attach a concurrency expression (input.tenant_id) with limitStrategy: GROUP_ROUND_ROBIN and explicit maxRuns per tenant so one customer enqueuing 10,000 jobs cannot starve other tenants sharing the same worker fleet.
- Use CANCEL_IN_PROGRESS or CANCEL_NEWEST concurrency policies for idempotent state-sync or webhook-refresh workflows so superseded runs drop automatically instead of wasting compute on stale payloads.
