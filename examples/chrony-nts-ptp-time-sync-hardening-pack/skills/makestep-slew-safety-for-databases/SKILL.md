---
name: makestep-slew-safety-for-databases
description: Avoid backward clock jumps that break CockroachDB/Spanner/Raft leases or billing timestamps.
---
# Safe Clock Slewing vs Stepping for Distributed Databases

## Operational Guidance
- Limit makestep 1.0 3 strictly to the first three updates at boot so running database servers smoothly slew small offsets instead of jumping backward mid-transaction.
- Enable rtcsync and driftfile /var/lib/chrony/drift and alert whenever chronyc tracking System time offset exceeds 10ms.
