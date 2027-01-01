---
name: delegated-slices-and-pidsmax-guards
description: Contain runaway thread/process leaks per tenant or worker pool.
---
# Slice Hierarchy Governance & TasksMax Fork-Bomb Guards

## Operational Guidance
- Organize daemons into dedicated parent slices (app.slice, batch.slice, monitoring.slice) with explicit TasksMax and MemorySwapMax=0 for latency-sensitive databases.
- Inspect live hierarchy limits cleanly with systemd-cgls, systemd-cgtop, and systemctl show <unit>.
