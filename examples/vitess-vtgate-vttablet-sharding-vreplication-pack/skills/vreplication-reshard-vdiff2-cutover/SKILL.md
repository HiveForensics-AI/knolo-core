---
name: vreplication-reshard-vdiff2-cutover
description: Split hot keyspaces live with reversible traffic cutover.
---
# VReplication Online Resharding & VDiff2 Consistency Proof

## Operational Guidance
- Run Reshard with tablet lag throttler enabled so source primaries stay below p99 latency budgets during the copy phase.
- Verify row-for-row parity using VDiff2 prior to SwitchTraffic --direction=forward and keep reverse VReplication running until rollback confidence is achieved.
