# Placement Groups, Gang Scheduling & OOM Killer Guardrails

## Resource Reservations & Deadlock Prevention
- When scheduling distributed training gangs (e.g., 4 GPUs across 1 node via `STRICT_PACK`), always set `placement_group_capture_child_tasks=False` if child helper tasks do not belong in the reserved bundle, preventing bundle exhaustion deadlocks.
- Set explicit `memory` reservations (`@ray.remote(memory=4 * 1024**3)`) on memory-heavy tasks so Ray's scheduler avoids co-locating too many workers on one node and triggering the Ray memory monitor OOM killer (default 95% threshold).
- Always release placement groups with `remove_placement_group(pg)` in `finally` blocks or bind their lifetime to a detached controller actor.
