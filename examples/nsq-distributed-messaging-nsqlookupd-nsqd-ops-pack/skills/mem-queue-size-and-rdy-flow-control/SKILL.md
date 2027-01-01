---
name: mem-queue-size-and-rdy-flow-control
description: Survive consumer outages without losing messages or overwhelming downstream databases.
---
# Disk-Backed Queue Spillover & Consumer RDY Backpressure

## Operational Guidance
- Size --mem-queue-size and --data-path on fast persistent disks so unconsumed messages spill cleanly to disk queues instead of exhausting nsqd RAM.
- Tune consumer MaxInFlight, MsgTimeout, and MaxAttempts explicitly, routing permanently failing payloads to an inspection log/store instead of infinite requeue loops.
