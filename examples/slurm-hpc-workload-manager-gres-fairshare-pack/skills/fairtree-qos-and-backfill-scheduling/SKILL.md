---
name: fairtree-qos-and-backfill-scheduling
description: Balance GPU cluster utilization across research teams without starving large multi-node jobs.
---
# FairTree Multi-Factor Priority, QoS & Backfill Tuning

## Operational Guidance
- Enable PriorityType=priority/multifactor with FairTree and per-QoS MaxTRESPerUser / MaxJobsPU limits stored in slurmdbd.
- Tune bf_window, bf_resolution, and bf_continue in SchedulerParameters so short single-node jobs backfill cleanly around reserved multi-node allocations.
