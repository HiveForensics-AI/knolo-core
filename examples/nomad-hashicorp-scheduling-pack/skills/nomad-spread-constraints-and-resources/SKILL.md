---
name: nomad-spread-constraints-and-resources
description: Avoid single-node outage correlation and OOM cascades in Nomad using distinct_hosts constraints, spread blocks, and memory_max caps.
---
# Placement, Spread & Resource Bounds

## Scheduling Hygiene
- Pair `constraint { operator = "distinct_hosts" value = "true" }` with `spread { attribute = "${node.datacenter}" }` so critical replicas distribute evenly across availability zones.
- Set realistic `memory` reservations plus `memory_max` only when node `memory_oversubscription` is intentionally enabled; never leave `memory` at default `300 MB` for JVM or Node.js services.
- Use `restart` + `reschedule` stanzas with bounded `attempts` and exponential `delay` so crash-looping tasks do not thrash client nodes.
